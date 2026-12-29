import { read_json } from './http.ts';
import type { provider_model, provider_model_metadata, provider_settings } from './types.ts';

const strings = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const result = [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim().toLowerCase()))];
  return result.length ? result.slice(0, 16) : undefined;
};

// Provider model catalogs are a zoo of differently named fields. Normalize what we can,
// leave unknown metadata unknown, and for the love of god don't guess capability from the
// model name like some braindead regex farmer.
export const model_metadata = (raw: unknown): provider_model_metadata | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  const modalities = value.modalities && typeof value.modalities === 'object' && !Array.isArray(value.modalities)
    ? value.modalities as Record<string, unknown>
    : undefined;
  const architecture = value.architecture && typeof value.architecture === 'object' && !Array.isArray(value.architecture)
    ? value.architecture as Record<string, unknown>
    : undefined;
  const input = strings(modalities?.input) ?? strings(architecture?.input_modalities);
  const output = strings(modalities?.output) ?? strings(architecture?.output_modalities);
  const family = typeof value.family === 'string' && value.family.trim() ? value.family.trim() : undefined;
  const reasoning = typeof value.reasoning === 'boolean' ? value.reasoning : typeof value.supports_reasoning === 'boolean' ? value.supports_reasoning : undefined;
  if (!family && reasoning === undefined && !input && !output) return undefined;
  return { ...(family && { family }), ...(reasoning !== undefined && { reasoning }), ...(input || output ? { modalities: { ...(input && { input }), ...(output && { output }) } } : {}) };
};

const headers_for = (settings: provider_settings, scheme: 'bearer' | 'anthropic' | 'google' = 'bearer'): Record<string, string> => {
  if (!settings.key) return {};
  if (scheme === 'anthropic') return { 'x-api-key': settings.key, 'anthropic-version': '2023-06-01' };
  if (scheme === 'google') return { 'x-goog-api-key': settings.key };
  return { authorization: `Bearer ${settings.key}` };
};

const get_json = async (url: string, settings: provider_settings, signal: AbortSignal, scheme?: 'bearer' | 'anthropic' | 'google') =>
  read_json(await fetch(url, { headers: headers_for(settings, scheme), redirect: 'error', signal }));

const address_of = (settings: provider_settings) => settings.address.replace(/\/+$/, '');

// OpenAI-compatible is a loose suggestion, not a spec. Pick whichever array the provider
// felt like sending (`data` or `models`), skip junk entries, keep metadata if it exists.
export const discover_openai_models = async (settings: provider_settings, signal: AbortSignal): Promise<provider_model[]> => {
  const data = await get_json(`${address_of(settings)}/models`, settings, signal) as { data?: unknown[]; models?: unknown[] };
  const items = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : null;
  if (!items) throw new Error('invalid model catalog');
  const models: provider_model[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : typeof item.name === 'string' ? item.name.trim() : '';
    if (!id) continue;
    const metadata = model_metadata(item);
    models.push({
      id,
      ...(typeof item.name === 'string' && item.name.trim() && item.name !== id ? { name: item.name.trim() } : {}),
      ...(metadata && { metadata })
    });
  }
  return models;
};

// Ollama's /api/tags gives us names and a dusty `details` blob. Turn capabilities into
// metadata; don't hallucinate the rest.
export const discover_ollama_models = async (settings: provider_settings, signal: AbortSignal): Promise<provider_model[]> => {
  const data = await get_json(`${address_of(settings)}/api/tags`, settings, signal) as { models?: unknown[] };
  if (!data || !Array.isArray(data.models)) throw new Error('invalid model catalog');
  const models: provider_model[] = [];
  for (const raw of data.models) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.name === 'string' ? item.name : typeof item.model === 'string' ? item.model : '';
    if (!id.trim()) continue;
    const details = item.details && typeof item.details === 'object' && !Array.isArray(item.details) ? item.details as Record<string, unknown> : undefined;
    const capabilities = Array.isArray(item.capabilities) ? strings(item.capabilities) : undefined;
    const metadata = model_metadata({ family: details?.family, modalities: capabilities ? { input: ['text'], output: capabilities } : undefined });
    models.push({ id: id.trim(), ...(metadata && { metadata }) });
  }
  return models;
};

export const discover_claude_models = async (settings: provider_settings, signal: AbortSignal): Promise<provider_model[]> => {
  const data = await get_json(`${address_of(settings)}/models`, settings, signal, 'anthropic') as { data?: unknown[] };
  if (!data || !Array.isArray(data.data)) throw new Error('invalid model catalog');
  const models: provider_model[] = [];
  for (const raw of data.data) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    models.push({
      id: item.id.trim(),
      ...(typeof item.display_name === 'string' && item.display_name ? { name: item.display_name } : {}),
      metadata: { modalities: { input: ['text', 'image'], output: ['text'] } }
    });
  }
  return models;
};

export const discover_gemini_models = async (settings: provider_settings, signal: AbortSignal, endpoint: string): Promise<provider_model[]> => {
  const data = await get_json(endpoint, settings, signal, 'google') as { models?: unknown[] };
  if (!data || !Array.isArray(data.models)) throw new Error('invalid model catalog');
  const models: provider_model[] = [];
  for (const raw of data.models) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.name !== 'string') continue;
    if (Array.isArray(item.supportedGenerationMethods) && !item.supportedGenerationMethods.includes('generateContent') && !item.supportedGenerationMethods.includes('predict')) continue;
    const id = item.name.replace(/^models\//, '').trim();
    if (!id) continue;
    const methods = Array.isArray(item.supportedGenerationMethods) ? item.supportedGenerationMethods : [];
    const output = methods.includes('predict') ? ['image'] : ['text'];
    models.push({
      id,
      ...(typeof item.displayName === 'string' && item.displayName ? { name: item.displayName } : {}),
      metadata: { modalities: { input: ['text', 'image'], output } }
    });
  }
  return models;
};
