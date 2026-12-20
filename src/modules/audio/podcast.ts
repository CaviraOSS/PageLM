import { spawn } from 'node:child_process';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { model } from '../ai/model.ts';
import { output_format } from '../ai/schema.ts';
import { open_db, owner_key } from '../db/sqlite.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { voxcpm } from './voxcpm.ts';
import { sdk_audio } from '../../providers/speechsdk/index.ts';

const script = z.object({ title: z.string().trim().min(1).max(500), summary: z.string().max(4000), segments: z.array(z.object({ spk: z.enum(['A', 'B']), md: z.string().trim().min(1).max(1200) }).strip()).min(8).max(16) }).strict();
const format = output_format(script);
type segment = z.infer<typeof script>['segments'][number];
let jobs: ReturnType<typeof realtime_jobs> | undefined, database: DatabaseSync | undefined;
const db = () => {
  if (database) return database;
  const store = open_db('podcasts.sqlite');
  store.exec('create table if not exists podcasts (id text primary key, owner text not null, audio blob not null, created integer not null)');
  return database = store;
};
export const podcast_audio = (token: string, id: string) => {
  const row = db().prepare('select audio from podcasts where id = ? and owner = ?').get(id, owner_key(token));
  return row?.audio instanceof Uint8Array ? row.audio : null;
};

const transcode = (input: Buffer, args: string[], limit: number) => new Promise<Buffer>((resolve, reject) => {
  const child = spawn('ffmpeg', ['-v', 'error', ...args], { stdio: ['pipe', 'pipe', 'ignore'] });
  const out: Buffer[] = [];
  let size = 0, failed = false;
  const timer = setTimeout(() => { failed = true; child.kill(); }, 30000);
  child.stdout.on('data', (chunk: Buffer) => { size += chunk.length; if (size > limit) { failed = true; child.kill(); } else out.push(chunk); });
  child.stdin.on('error', () => { failed = true; });
  child.on('error', () => { failed = true; });
  child.on('close', code => { clearTimeout(timer); if (failed || code !== 0 || !size) reject(new Error('audio encoding failed')); else resolve(Buffer.concat(out)); });
  child.stdin.end(input);
});

export const synthesize = async (segments: segment[], key: string, request: typeof fetch = fetch, progress?: (index: number) => void, provider: 'openai' | 'eleven' | 'google' | 'voxcpm' | 'edge' = 'openai', google?: (text: string, voice: string) => Promise<Uint8Array>, edge?: (text: string, voice: string) => AsyncIterable<Uint8Array>) => {
  const chunks: Buffer[] = [];
  let total = 0;
  const client = provider === 'google' && !google ? new (await import('@google-cloud/text-to-speech')).v1beta1.TextToSpeechClient() : null;
  try {
  for (const [index, segment] of segments.entries()) {
    if (provider === 'edge') {
      const voice = segment.spk === 'A' ? process.env.TTS_VOICE_EDGE || 'en-US-AvaNeural' : process.env.TTS_VOICE_ALT_EDGE || 'en-US-AndrewNeural';
      if (!/^[a-zA-Z0-9-]{3,100}$/.test(voice)) throw new Error('invalid voice');
      const stream = edge ? edge(segment.md, voice) : new (await import('node-edge-tts')).EdgeTTS({ voice, lang: voice.split('-').slice(0, 2).join('-'), outputFormat: 'audio-24khz-96kbitrate-mono-mp3', timeout: 30000 }).streamAudio(segment.md);
      const parts: Buffer[] = [];
      let size = 0;
      for await (const item of stream) {
        if (!(item instanceof Uint8Array)) continue;
        size += item.length; if (size > 8 * 1024 * 1024) throw new Error('audio too large');
        parts.push(Buffer.from(item));
      }
      if (!size) throw new Error('empty audio');
      const audio = await transcode(Buffer.concat(parts), ['-f', 'mp3', '-i', 'pipe:0', '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], 32 * 1024 * 1024 - total);
      total += audio.length; chunks.push(audio); progress?.(index);
      continue;
    }
    if (provider === 'voxcpm') {
      const wav = await voxcpm(segment.md, key, request);
      const audio = await transcode(wav, ['-f', 'wav', '-i', 'pipe:0', '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], 32 * 1024 * 1024 - total);
      total += audio.length; chunks.push(audio); progress?.(index);
      continue;
    }
    if (provider === 'google') {
      const voice = segment.spk === 'A' ? process.env.TTS_VOICE_GOOGLE || 'en-US-Neural2-F' : process.env.TTS_VOICE_ALT_GOOGLE || 'en-US-Neural2-D';
      if (!/^[a-zA-Z0-9-]{3,100}$/.test(voice)) throw new Error('invalid voice');
      let audio: Uint8Array;
      if (google) audio = await google(segment.md, voice);
      else {
        if (!client) throw new Error('speech client unavailable');
        const [response] = await client.synthesizeSpeech({ input: { text: segment.md }, voice: { languageCode: voice.split('-').slice(0, 2).join('-'), name: voice }, audioConfig: { audioEncoding: 'PCM', sampleRateHertz: 24000 } }, { timeout: 60000 });
        if (!response.audioContent) throw new Error('empty audio');
        audio = typeof response.audioContent === 'string' ? Buffer.from(response.audioContent, 'base64') : response.audioContent;
      }
      total += audio.length;
      if (!audio.length || total > 32 * 1024 * 1024) throw new Error('invalid audio');
      chunks.push(Buffer.from(audio)); progress?.(index);
      continue;
    }
    const voice = segment.spk === 'A' ? process.env.ELEVEN_VOICE_A : process.env.ELEVEN_VOICE_B || process.env.ELEVEN_VOICE_A;
    if (provider === 'eleven' && (!voice || !/^[a-zA-Z0-9_-]{1,100}$/.test(voice))) throw new Error('invalid voice');
    const url = provider === 'openai' ? 'https://api.openai.com/v1/audio/speech' : `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=pcm_24000`;
    const response = await request(url, {
      method: 'POST', headers: { ...(provider === 'openai' ? { authorization: `Bearer ${key}` } : { 'xi-api-key': key }), 'content-type': 'application/json' },
      body: JSON.stringify(provider === 'openai' ? { model: 'tts-1', voice: segment.spk === 'A' ? 'alloy' : 'nova', input: segment.md, response_format: 'pcm' } : { text: segment.md, model_id: 'eleven_multilingual_v2' }),
      redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('speech failed'); }
    if (!response.body) throw new Error('speech failed');
    const reader = response.body.getReader();
    try {
      for (;;) {
        const part = await reader.read(); if (part.done) break;
        total += part.value.length;
        if (total > 32 * 1024 * 1024) throw new Error('audio too large');
        chunks.push(Buffer.from(part.value));
      }
    } finally { await reader.cancel().catch(() => {}); }
    progress?.(index);
  }
  } finally { if (client) await client.close(); }
  if (!total) throw new Error('empty audio');
  return await transcode(Buffer.concat(chunks), ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', '-f', 'mp3', 'pipe:1'], 16 * 1024 * 1024);
};

export const start_podcast = (token: string, topic: string) => {
  const queue = jobs ||= realtime_jobs(), id = queue.create(token, 'podcast');
  if (!id) return null;
  void (async () => {
    const provider = process.env.TTS_PROVIDER || 'edge';
    if (provider !== 'openai' && provider !== 'eleven' && provider !== 'google' && provider !== 'voxcpm' && provider !== 'edge' && provider !== 'speechsdk') throw new Error('unsupported speech provider');
    const key = provider === 'openai' ? process.env.OPENAI_API_KEY : provider === 'eleven' ? process.env.ELEVEN_API_KEY || process.env.ELEVENLABS_API_KEY : provider === 'voxcpm' ? process.env.VOXCPM_API_KEY : '';
    if (provider !== 'google' && provider !== 'edge' && provider !== 'speechsdk' && !key) throw new Error('missing credentials');
    const raw = await model('write a natural educational two-speaker podcast. Return JSON only: title, summary, segments of {spk: A or B, md: spoken text}. Use 8 to 16 alternating segments.', topic, process.env, [], format);
    const data = script.parse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')));
    queue.emit(id, { type: 'script', data });
    const audio = provider === 'speechsdk' ? await sdk_audio(data.segments) : await synthesize(data.segments, key || '', fetch, index => queue.emit(id, { type: 'audio_progress', i: index, len: data.segments.length }), provider);
    if (provider === 'speechsdk') queue.emit(id, { type: 'audio_progress', i: data.segments.length - 1, len: data.segments.length });
    db().prepare('insert into podcasts (id, owner, audio, created) values (?, ?, ?, ?)').run(id, owner_key(token), audio, Date.now());
    const file = `/podcast/download/${id}/podcast.mp3`;
    queue.emit(id, { type: 'audio', file, filename: 'podcast.mp3' });
    queue.emit(id, { type: 'done' });
  })().catch(() => queue.emit(id, { type: 'error', error: 'podcast generation failed' })).finally(() => queue.finish(id));
  return id;
};

