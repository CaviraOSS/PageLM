import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { provider_model_metadata } from '../../providers/types.ts';

export type env = Record<string, string | undefined>;
export type model_source = 'provider' | 'manual' | 'configured';
export type model_entry = { id: string; source: model_source; name?: string; mode?: string; max?: number; metadata?: provider_model_metadata };
export type model_config = { global: string[]; providers: Record<string, string[]> };
export type runtime_settings = { provider: string | null; model: string | null; manual: Record<string, string[]>; updated: number };

export class ModelError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'ModelError';
  }
}

const CONTROL = /[\u0000-\u001f\u007f]/;

export const valid_model_name = (raw: unknown): string => {
  if (typeof raw !== 'string') throw new ModelError('model name is required');
  const value = raw.trim();
  if (!value || value.length > 200 || CONTROL.test(value)) throw new ModelError('invalid model name');
  return value;
};

const clean_list = (value: unknown): string[] => {
  if (value === undefined || value === null) return [];
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,\n]/) : [];
  const result: string[] = [], seen = new Set<string>();
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    if (!name || name.length > 200 || CONTROL.test(name) || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
    if (result.length >= 500) break;
  }
  return result;
};

export const env_list = (value: unknown): string[] => clean_list(value);

export const manual_env_names = (provider: string, model_env: string | undefined, extras: Record<string, string[]>): string[] => {
  const names = [model_env ? model_env.replace(/_MODEL$/, '_MANUAL_MODELS') : undefined, ...(extras[provider] || [])];
  return [...new Set(names.filter((name): name is string => !!name))];
};

const config_path = (env: env) => env.MODEL_CONFIG_PATH || join(process.cwd(), 'models.config.json');

export const read_model_config = (env: env = process.env): model_config => {
  const result: model_config = { global: [], providers: {} };
  let raw: string;
  try { raw = readFileSync(config_path(env), 'utf8'); }
  catch { return result; }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return result; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result;
  const root = parsed as Record<string, unknown>;
  result.global = clean_list(root.models);
  if (root.providers && typeof root.providers === 'object' && !Array.isArray(root.providers)) {
    for (const [id, value] of Object.entries(root.providers as Record<string, unknown>)) {
      if (Array.isArray(value)) result.providers[id] = clean_list(value);
      else if (value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>).models)) {
        result.providers[id] = clean_list((value as Record<string, unknown>).models);
      }
    }
  }
  return result;
};

const state_path = () => join(process.cwd(), 'storage', 'model-settings.json');

export const runtime_state = (): runtime_settings => {
  const empty: runtime_settings = { provider: null, model: null, manual: {}, updated: 0 };
  let raw: string;
  try { raw = readFileSync(state_path(), 'utf8'); }
  catch { return empty; }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return empty; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
  const value = parsed as Record<string, unknown>;
  const manual: Record<string, string[]> = {};
  if (value.manual && typeof value.manual === 'object' && !Array.isArray(value.manual)) {
    for (const [id, list] of Object.entries(value.manual as Record<string, unknown>)) {
      const clean = clean_list(list);
      if (clean.length) manual[id] = clean;
    }
  }
  return {
    provider: typeof value.provider === 'string' && value.provider ? value.provider : null,
    model: typeof value.model === 'string' && value.model ? value.model : null,
    manual,
    updated: Number.isFinite(Number(value.updated)) ? Number(value.updated) : 0
  };
};

const save_state = (state: runtime_settings) => {
  const dir = join(process.cwd(), 'storage');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = state_path(), temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
};

export const save_selection = (provider: string, model: string): runtime_settings => {
  const current = runtime_state();
  const next: runtime_settings = { ...current, provider, model, updated: Date.now() };
  save_state(next);
  return next;
};

export const add_runtime_manual = (provider: string, model: string): string[] => {
  const current = runtime_state();
  const list = current.manual[provider] || [];
  if (!list.includes(model)) list.push(model);
  const next: runtime_settings = { ...current, manual: { ...current.manual, [provider]: list }, updated: Date.now() };
  save_state(next);
  return [...list];
};

export const remove_runtime_manual = (provider: string, model: string): string[] => {
  const current = runtime_state();
  const list = (current.manual[provider] || []).filter(item => item !== model);
  const manual = { ...current.manual };
  if (list.length) manual[provider] = list; else delete manual[provider];
  const next: runtime_settings = { ...current, manual, updated: Date.now() };
  save_state(next);
  return list;
};
