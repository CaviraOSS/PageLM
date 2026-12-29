import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import busboy from 'busboy';
import { z } from 'zod';
import { gradium_transcribe } from '../../providers/gradium/transcribe.ts';
import { transcode } from './ffmpeg.ts';

export const providers = z.enum(['openai', 'google', 'assemblyai', 'elevenlabs', 'openrouter', 'gradium']);
type provider = z.infer<typeof providers>;
type audio = { filename: string; mime: string; data: Buffer };

export const parse_audio = (headers: Record<string, string>, stream: Readable): Promise<{ provider?: string; file: audio }> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  // Busboy signals size and part limits when reached, so allow one extra byte or part.
  try { parser = busboy({ headers, limits: { fileSize: 10 * 1024 * 1024 + 1, files: 1, fields: 1, parts: 3, fieldSize: 65 } }); }
  catch { reject(new Error('invalid upload')); return; }
  let provider: string | undefined, file: audio | undefined, invalid = false, size = 0;
  // Include multipart overhead beyond the 10 MiB recording limit.
  stream.on('data', chunk => {
    size += chunk.length;
    if (size > 10 * 1048576 + 262144) {
      invalid = true; stream.unpipe(parser); parser.destroy(); stream.destroy(); reject(new Error('upload too large'));
    }
  });
  parser.on('field', (name, value, info) => { if (name !== 'provider' || provider !== undefined || info.valueTruncated) invalid = true; else provider = value; });
  parser.on('file', (_name, input, info) => {
    const chunks: Buffer[] = [], filename = (info.filename || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255);
    if (!filename || !/^(audio|video)\//.test(info.mimeType)) invalid = true;
    input.on('data', chunk => chunks.push(chunk));
    input.on('limit', () => { invalid = true; });
    input.on('error', () => { invalid = true; });
    input.on('end', () => { file = { filename, mime: info.mimeType, data: Buffer.concat(chunks) }; });
  });
  for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit'] as const) parser.on(event, () => { invalid = true; });
  parser.on('error', () => reject(new Error('invalid upload')));
  stream.on('error', () => { parser.destroy(); reject(new Error('upload interrupted')); });
  stream.on('close', () => { if (!stream.readableEnded) { parser.destroy(); reject(new Error('upload interrupted')); } });
  parser.on('close', () => invalid || !file?.data.length ? reject(new Error('invalid upload')) : resolve({ provider, file }));
  stream.pipe(parser);
});

const json = async (response: Response): Promise<unknown> => {
  if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('transcription service failed'); }
  if (!response.body) throw new Error('transcription service failed');
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.length; if (size > 1048576) throw new Error('response too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

export const google_audio = async (data: Buffer, signal?: AbortSignal) => {
  try {
    return await transcode(data, ['-nostdin', '-protocol_whitelist', 'pipe', '-i', 'pipe:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'], 60 * 16000 * 2, signal);
  } catch (err) {
    if (err instanceof Error && err.message === 'audio too large') throw new Error('google audio exceeds 60 seconds');
    if (err instanceof Error && err.message === 'audio encoding failed') throw new Error('invalid google audio');
    throw err;
  }
};

export const transcribe = async (file: audio, provider: provider, abort?: AbortSignal) => {
  const timeout = AbortSignal.timeout(120000), signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  if (provider === 'gradium') return {text: await gradium_transcribe(file.data, signal), provider};
  if (provider === 'google') {
    const data = await google_audio(file.data, signal);
    const { SpeechClient } = await import('@google-cloud/speech');
    const client = new SpeechClient();
    try {
      const [response] = await client.recognize({ audio: { content: data }, config: { encoding: 'LINEAR16', sampleRateHertz: 16000, languageCode: 'en-US', enableAutomaticPunctuation: true } }, { timeout: 120000, signal });
      const alternatives = (response.results || []).map(result => result.alternatives?.[0]);
      return { text: alternatives.map(item => item?.transcript || '').join(' '), provider, confidence: alternatives[0]?.confidence ?? undefined };
    } finally { await client.close(); }
  }
  const data = new Uint8Array(file.data);
  if (provider === 'assemblyai') {
    const key = process.env.ASSEMBLYAI_API_KEY;
    if (!key) throw new Error('missing credentials');
    const headers = { authorization: key };
    const upload = z.object({ upload_url: z.url() }).parse(await json(await fetch('https://api.assemblyai.com/v2/upload', { method: 'POST', headers, body: data, signal, redirect: 'error' })));
    const job = z.object({ id: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/) }).parse(await json(await fetch('https://api.assemblyai.com/v2/transcript', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ audio_url: upload.upload_url }), signal, redirect: 'error' })));
    for (;;) {
      await delay(3000, undefined, { signal });
      const result = z.object({ status: z.enum(['queued', 'processing', 'completed', 'error']), text: z.string().max(1000000).nullable().optional(), confidence: z.number().nullable().optional() }).parse(await json(await fetch(`https://api.assemblyai.com/v2/transcript/${job.id}`, { headers, signal, redirect: 'error' })));
      if (result.status === 'error') throw new Error('transcription failed');
      if (result.status === 'completed') return { text: result.text || '', provider, confidence: result.confidence ?? undefined };
    }
  }
  const key = provider === 'openai' ? process.env.OPENAI_API_KEY : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.ELEVENLABS_API_KEY || process.env.ELEVEN_API_KEY;
  if (!key) throw new Error('missing credentials');
  const form = new FormData();
  form.set('file', new Blob([data], { type: file.mime }), file.filename);
  form.set(provider === 'elevenlabs' ? 'model_id' : 'model', provider === 'openai' ? 'whisper-1' : provider === 'openrouter' ? process.env.OPENROUTER_STT_MODEL || 'openai/whisper-large-v3-turbo' : process.env.ELEVEN_STT_MODEL || 'scribe_v2');
  const url = provider === 'openai' ? 'https://api.openai.com/v1/audio/transcriptions' : provider === 'openrouter' ? 'https://openrouter.ai/api/v1/audio/transcriptions' : 'https://api.elevenlabs.io/v1/speech-to-text';
  const response = await fetch(url, { method: 'POST', headers: provider === 'elevenlabs' ? { 'xi-api-key': key } : { authorization: `Bearer ${key}` }, body: form, signal, redirect: 'error' });
  const result = z.object({ text: z.string().max(1000000) }).parse(await json(response));
  return { text: result.text, provider };
};
