import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { list_models, validate_provider_config } from './models.ts';
import { provider_branding } from './branding.ts';
import { normalize_provider, provider_connection_envs, provider_has, provider_ids, provider_label, provider_settings } from './index.ts';
import { ModelError, save_selection, valid_model_name, type env } from './state.ts';

const CONTROL = /[\u0000-\u001f\u007f]/;
const ENV_KEY = /^[A-Z_][A-Z0-9_]*$/;
const SAFE_VALUE = /^[A-Za-z0-9_./:@,+=-]+$/;

const has_value = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const saved_selection = (cwd: string): boolean => {
  try {
    const parsed = JSON.parse(readFileSync(join(cwd, 'storage', 'model-settings.json'), 'utf8')) as Record<string, unknown>;
    return typeof parsed.provider === 'string' && parsed.provider.trim().length > 0 && typeof parsed.model === 'string' && parsed.model.trim().length > 0;
  } catch {
    return false;
  }
};

export const setup_required = (environment: env = process.env, cwd: string = process.cwd()): boolean => {
  if (has_value(environment.LLM_PROVIDER)) return false;
  for (const id of provider_ids()) {
    const connection = provider_connection_envs(id);
    if (connection?.keys.some(key => has_value(environment[key]))) return false;
  }
  return !saved_selection(cwd);
};

export const setup_providers = (environment: env = process.env) => provider_ids().map(id => {
  const connection = provider_connection_envs(id)!;
  const settings = provider_settings(id, environment).settings;
  const defaults = provider_settings(id, {}).settings;
  return {
    id,
    label: provider_label(id),
    ...provider_branding(id),
    apiKeyEnv: connection.keys[0] || null,
    baseUrlEnv: connection.base ?? null,
    modelEnv: connection.model,
    baseUrl: settings.address,
    modelDefault: defaults.name,
    keyRequired: connection.required,
    configured: connection.required ? connection.keys.some(key => has_value(environment[key])) : true
  };
});

const format_env_value = (value: string): string => {
  if (value.length > 0 && SAFE_VALUE.test(value)) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
};

// Don't be a clanker about .env: keep comments/order, quote unsafe values, and write
// through a 0600 temp file + rename so a crash doesn't leave someone half-configured.
export const update_env_file = (directory: string, updates: Record<string, string | null>): void => {
  for (const [key, value] of Object.entries(updates)) {
    if (!ENV_KEY.test(key)) throw new Error('invalid env key');
    if (value !== null && (typeof value !== 'string' || CONTROL.test(value))) throw new Error('invalid env value');
  }
  let existing = '';
  try { existing = readFileSync(join(directory, '.env'), 'utf8'); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
  const lines = existing ? existing.split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const pending = new Map(Object.entries(updates));
  const next: string[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/);
    if (!match || !pending.has(match[1])) {
      next.push(line);
      continue;
    }
    const key = match[1];
    const value = pending.get(key);
    pending.delete(key);
    if (value !== null && value !== undefined) next.push(`${key}=${format_env_value(value)}`);
  }
  for (const [key, value] of pending) {
    if (value !== null && value !== undefined) next.push(`${key}=${format_env_value(value)}`);
  }
  mkdirSync(directory, { recursive: true });
  const file = join(directory, '.env');
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, next.length ? `${next.join('\n')}\n` : '', { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
};

type setup_input = { provider?: unknown; apiKey?: unknown; baseUrl?: unknown; model?: unknown };

const setup_strings = (input: setup_input, connection: NonNullable<ReturnType<typeof provider_connection_envs>>) => {
  const provider = normalize_provider(String(input.provider ?? '').trim());
  if (!provider_has(provider)) throw new ModelError('unsupported model provider');
  const api_key = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  const base_url = typeof input.baseUrl === 'string' ? input.baseUrl.trim() : '';
  if (CONTROL.test(api_key)) throw new ModelError('invalid api key');
  if (CONTROL.test(base_url)) throw new ModelError('invalid base url');
  if (base_url && !connection.base) throw new ModelError('base url is not configurable');
  return { provider, api_key, base_url };
};

// Validate the whole thing before touching disk or process.env. If this blows up halfway,
// the user gets to restart the server and hate us forever.
export const save_setup = (input: setup_input, environment: env = process.env) => {
  const id = normalize_provider(String(input.provider ?? '').trim());
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const connection = provider_connection_envs(id)!;
  const { api_key, base_url } = setup_strings(input, connection);
  const model = valid_model_name(input.model);
  const candidate: env = { ...environment, LLM_PROVIDER: id, [connection.model]: model };
  if (api_key) candidate[connection.keys[0]] = api_key;
  if (base_url) candidate[connection.base!] = base_url;
  else if (connection.base) delete candidate[connection.base];
  validate_provider_config(id, candidate);
  const updates: Record<string, string | null> = { LLM_PROVIDER: id, [connection.model]: model };
  const effective_key = api_key || connection.keys.map(key => environment[key]).find(has_value);
  if (effective_key) updates[connection.keys[0]] = effective_key;
  if (connection.base) updates[connection.base] = base_url || null;
  update_env_file(process.cwd(), updates);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) delete process.env[key];
    else process.env[key] = value;
    if (environment !== process.env) {
      if (value === null) delete environment[key];
      else environment[key] = value;
    }
  }
  save_selection(id, model);
  return { provider: id, model, setupRequired: false as const };
};

export const discover_setup_models = async (input: setup_input, environment: env = process.env, abort?: AbortSignal) => {
  const id = normalize_provider(String(input.provider ?? '').trim());
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const connection = provider_connection_envs(id)!;
  const { api_key, base_url } = setup_strings(input, connection);
  const candidate: env = { ...environment };
  if (api_key) candidate[connection.keys[0]] = api_key;
  if (base_url) candidate[connection.base!] = base_url;
  const result = await list_models(id, candidate, abort);
  return { provider: result.provider, models: result.models, remoteError: result.remoteError };
};
