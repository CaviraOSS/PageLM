import { read_json } from '../http.ts';

type model = { name: string; mode?: string; max?: number };
let cached: { url: string; key?: string; expires: number; models: model[] } | undefined;

const positive = (value: unknown): number | undefined => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
const parse = (data: unknown, detailed: boolean): model[] => {
  if (!data || typeof data !== 'object' || !('data' in data) || !Array.isArray(data.data)) throw new Error('invalid model catalog');
  const models: model[] = [], seen = new Set<string>();
  for (const value of data.data as unknown[]) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>, name = detailed ? item.model_name : item.id;
    if (typeof name !== 'string' || !name.trim() || seen.has(name)) continue;
    seen.add(name);
    const info = detailed && item.model_info && typeof item.model_info === 'object' ? item.model_info as Record<string, unknown> : {};
    const output = positive(info.max_output_tokens), legacy = positive(info.max_tokens), input = positive(info.max_input_tokens);
    models.push({ name, ...(typeof info.mode === 'string' && { mode: info.mode }), ...(output ? { max: output } : legacy && input && legacy < input ? { max: legacy } : {}) });
  }
  return models;
};

export const catalog = async (base: URL, key: string | undefined, signal: AbortSignal) => {
  if (cached && cached.url === base.href && cached.key === key && cached.expires > Date.now()) return cached.models;
  const request = async (detailed: boolean) => {
    const url = new URL(base);
    const root = base.pathname.replace(/\/+$/, '').replace(/\/v1$/, '');
    url.pathname = detailed ? `${root}/model/info` : `${root}/v1/models`;
    const timeout = AbortSignal.timeout(5000);
    return parse(await read_json(await fetch(url, { headers: key ? { authorization: `Bearer ${key}` } : {}, redirect: 'error', signal: AbortSignal.any([signal, timeout]) })), detailed);
  };
  let models: model[];
  try { models = await request(true); }
  catch { signal.throwIfAborted(); models = await request(false); }
  cached = { url: base.href, key, expires: Date.now() + 60000, models };
  return models;
};
