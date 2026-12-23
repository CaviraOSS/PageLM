import { read_json } from '../http.ts';
import { normalize_provider, provider_settings } from '../llm/index.ts';

type env = Record<string, string | undefined>;
export type generated_image = { data: Uint8Array; mime: 'image/png' | 'image/jpeg' };

const MAX_BYTES = 8 * 1024 * 1024;
const loopback = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
const signal_for = (abort?: AbortSignal) => abort ? AbortSignal.any([abort, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000);
const confirms_off = (env: env) => /^(off|false|0)$/i.test(env.SMARTNOTES_IMAGES || '');
const magic = (bytes: Uint8Array): 'image/png' | 'image/jpeg' | null => bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ? 'image/png'
  : bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    ? 'image/jpeg'
    : null;

const from_bytes = (bytes: Uint8Array): generated_image => {
  const mime = magic(bytes);
  if (!mime) throw new Error('invalid image');
  if (bytes.length > MAX_BYTES) throw new Error('image too large');
  return { data: new Uint8Array(bytes), mime };
};

const read_image = async (response: Response, signal: AbortSignal): Promise<generated_image> => {
  if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw new Error('image request failed'); }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'image/png' && type !== 'image/jpeg') { await response.body.cancel().catch(() => {}); throw new Error('invalid image type'); }
  const reader = response.body.getReader(), parts: Uint8Array[] = [];
  let size = 0, timed_out = false;
  const timer = setTimeout(() => { timed_out = true; void reader.cancel().catch(() => {}); }, 30000);
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > MAX_BYTES) throw new Error('image too large');
      parts.push(part.value);
    }
  } catch (err) {
    if (timed_out) throw new Error('image request failed');
    throw err;
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => {});
    try { signal.throwIfAborted(); } catch { throw new Error('image request failed'); }
  }
  const bytes = Buffer.concat(parts);
  if (!bytes.length) throw new Error('invalid image');
  const mime = magic(bytes);
  if (!mime) throw new Error('invalid image');
  return { data: new Uint8Array(bytes), mime };
};

const decode_base64 = (value: string): generated_image => {
  if (!value || value.length > 12_000_000) throw new Error('image too large');
  return from_bytes(Buffer.from(value, 'base64'));
};

const openai_image = async (provider: string, model: string, prompt: string, env: env, signal: AbortSignal) => {
  const settings = provider_settings(provider, env).settings;
  if (settings.protocol !== 'openai' && provider !== 'leaflow' && provider !== 'openai') throw new Error('image provider unsupported');
  const base = new URL(settings.address), local = loopback(base);
  const custom_http = (provider === 'openai' || provider === 'leaflow') && env[provider === 'leaflow' ? 'LEAFLOW_BASE_URL' : 'OPENAI_BASE_URL'];
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((settings.proxy || custom_http) && base.protocol === 'http:' && local))) throw new Error('invalid image url');
  if (!settings.key && !(settings.proxy && local)) throw new Error('model credentials missing');
  const url = new URL(base);
  url.pathname = `${base.pathname.replace(/\/+$/, '')}/images/generations`;
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', ...(settings.key ? { authorization: `Bearer ${settings.key}` } : {}) },
    body: JSON.stringify({ model, prompt, n: 1, size: '1024x1024' })
  });
  const data = await read_json(response, 12_000_000);
  const item = data && typeof data === 'object' && Array.isArray((data as { data?: unknown }).data) ? (data as { data: unknown[] }).data[0] : null;
  if (!item || typeof item !== 'object') throw new Error('invalid image response');
  const image = item as { b64_json?: unknown; url?: unknown };
  if (typeof image.b64_json === 'string') return decode_base64(image.b64_json);
  if (typeof image.url !== 'string' || image.url.length > 4096) throw new Error('invalid image response');
  const source = new URL(image.url);
  if (source.username || source.password || source.search || source.hash || !(source.protocol === 'https:' || (source.protocol === 'http:' && local && loopback(source)))) throw new Error('invalid image url');
  const download = await fetch(source, { redirect: 'error', signal });
  return await read_image(download, signal);
};

const gemini_image = async (provider: string, model: string, prompt: string, env: env, signal: AbortSignal) => {
  const settings = provider_settings(provider, env).settings;
  if (!settings.key) throw new Error('model credentials missing');
  const id = model.replace(/^models\//, '');
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(id)) throw new Error('invalid image model');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:predict`;
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': settings.key },
    body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '1:1' } })
  });
  const data = await read_json(response, 12_000_000) as { predictions?: { bytesBase64Encoded?: unknown; mimeType?: unknown }[] };
  const prediction = data && Array.isArray(data.predictions) ? data.predictions[0] : null;
  if (!prediction || typeof prediction.bytesBase64Encoded !== 'string') throw new Error('invalid image response');
  return decode_base64(prediction.bytesBase64Encoded);
};

export const image_adapter = (provider: string, env: env = process.env): 'openai' | 'gemini' | null => {
  const id = normalize_provider(provider);
  if (id === 'gemini') return 'gemini';
  try {
    const settings = provider_settings(id, env).settings;
    if (id === 'leaflow' || id === 'openai' || settings.protocol === 'openai') return 'openai';
  } catch {}
  return null;
};

export const generate_image_with = async (provider: string, model: string, prompt: string, env: env = process.env, abort?: AbortSignal): Promise<generated_image> => {
  if (confirms_off(env)) throw new Error('image generation disabled');
  const text = prompt.trim();
  if (!text || text.length > 4000) throw new Error('invalid image prompt');
  if (!/^[a-zA-Z0-9._/:@-]{1,200}$/.test(model)) throw new Error('invalid image model');
  const id = normalize_provider(provider), adapter = image_adapter(id, env);
  if (!adapter) throw new Error('image provider unsupported');
  const signal = signal_for(abort);
  signal.throwIfAborted();
  return adapter === 'gemini'
    ? gemini_image(id, model, text, env, signal)
    : openai_image(id, model, text, env, signal);
};

export const illustration = async (prompt: string, env: env = process.env, abort?: AbortSignal): Promise<generated_image | null> => {
  if (!env.LEAFLOW_API_KEY || confirms_off(env)) return null;
  return generate_image_with('leaflow', env.LEAFLOW_IMAGE_MODEL || 'qwen-image-2.1-turbo', prompt, env, abort);
};
