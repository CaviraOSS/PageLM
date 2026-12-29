import { discover_gemini_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';
const default_model = 'gemini-3.5-flash-lite';

export const settings = (env: Record<string, string | undefined>) => ({
  protocol: 'openai' as const, address: 'https://generativelanguage.googleapis.com/v1beta/openai',
  key: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.gemini,
  name: env.GEMINI_MODEL || env.gemini_model || default_model
});

export const provider = {
  image: { adapter: 'gemini', endpoint },
  response: { thought_content: true },
  discover: (settings, signal) => discover_gemini_models(settings, signal, endpoint),
  id: 'gemini',
  label: 'Gemini',
  accent: '#9db9ff',
  connection: { keys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], model: 'GEMINI_MODEL', required: true },
  manual_env_extras: ['GOOGLE_MANUAL_MODELS'],
  settings
} satisfies provider_definition;

export interface Options { model?: string; system?: string; temperature?: number; tokens?: number }
export interface Part { text?: string; inlineData?: { mimeType: string; data: string } }
export interface Message { role: 'user' | 'model'; parts: Part[] }

type payload = { candidates?: { finishReason?: string; content?: { parts?: { text?: unknown }[] } }[] };
const extract = (data: payload) => {
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason && candidate.finishReason !== 'STOP') throw new Error('incomplete Gemini response');
  return candidate?.content?.parts?.map(part => typeof part.text === 'string' ? part.text : '').join('') || '';
};
const build = (contents: Message[], options: Options) => ({
  contents,
  ...(options.system && { systemInstruction: { parts: [{ text: options.system }] } }),
  generationConfig: { ...(options.temperature !== undefined && { temperature: options.temperature }), maxOutputTokens: options.tokens ?? 16384 }
});
const request = async (secret: string, contents: Message[], options: Options, streaming = false) => {
  if (!secret) throw new Error('missing API secret');
  if (options.tokens !== undefined && (!Number.isSafeInteger(options.tokens) || options.tokens < 1)) throw new Error('invalid token limit');
  const name = options.model || default_model;
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(name)) throw new Error('invalid model');
  const url = `${endpoint}/${name}:${streaming ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': secret }, body: JSON.stringify(build(contents, options)), signal: AbortSignal.timeout(60000), redirect: 'error' });
  if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new Error(`Gemini request failed (${res.status})`); }
  if (!res.body) throw new Error(`Gemini request failed (${res.status})`);
  return res.body.getReader();
};
const read = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.length; if (size > 1048576) throw new Error('Gemini response too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks).toString('utf8');
};
const complete = async (secret: string, contents: Message[], options: Options) => {
  const text = extract(JSON.parse(await read(await request(secret, contents, options))) as payload);
  if (!text || text.length > 128000) throw new Error('invalid Gemini response');
  return text;
};

export const generate = (secret: string, prompt: string, options: Options = {}) => complete(secret, [{ role: 'user', parts: [{ text: prompt }] }], options);
export const chat = async (secret: string, history: Message[], message: string, options: Options = {}) => {
  const updated: Message[] = [...history, { role: 'user', parts: [{ text: message }] }];
  const reply = await complete(secret, updated, options);
  return { reply, history: [...updated, { role: 'model' as const, parts: [{ text: reply }] }] };
};
export const vision = (secret: string, image: string, mime: string, prompt: string, options: Options = {}) =>
  complete(secret, [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: image } }] }], options);

export const stream = async (secret: string, prompt: string, callback: (text: string) => void, options: Options = {}) => {
  const reader = await request(secret, [{ role: 'user', parts: [{ text: prompt }] }], options, true);
  const decoder = new TextDecoder(); let buffer = '', output = '', size = 0;
  const consume = (event: string) => {
    const raw = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!raw) return;
    const text = extract(JSON.parse(raw) as payload);
    if (output.length + text.length > 128000) throw new Error('Gemini response too large');
    if (text) { output += text; callback(text); }
  };
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.length; if (size > 1048576) throw new Error('Gemini response too large');
      buffer += decoder.decode(part.value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/); buffer = events.pop() || '';
      for (const event of events) consume(event);
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } finally { await reader.cancel().catch(() => {}); }
  if (!output) throw new Error('invalid Gemini response');
  return output;
};
