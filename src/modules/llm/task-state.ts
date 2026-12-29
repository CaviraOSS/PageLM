import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { env } from './state.ts';

export type task_id = 'notes' | 'images' | 'study';
export const task_ids: task_id[] = ['notes', 'images', 'study'];

export type task_preference = { provider: string; model: string };
export type task_outcome = {
  successes: number;
  failures: number;
  consecutiveFailures: number;
  lastSuccessAt: number;
  lastFailureAt: number;
  failureTimes: number[];
};
export type task_routing_state = {
  version: 1;
  preferences: Partial<Record<task_id, task_preference>>;
  stats: Partial<Record<task_id, Record<string, Record<string, task_outcome>>>>;
  updated: number;
};

const CONTROL = /[\u0000-\u001f\u007f]/;
const clean_name = (value: unknown): string | null => typeof value === 'string' && value.trim() && value.length <= 200 && !CONTROL.test(value) ? value.trim() : null;
const finite_nonnegative = (value: unknown) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.floor(Number(value)) : 0;
const is_task = (value: unknown): value is task_id => value === 'notes' || value === 'images' || value === 'study';

const state_path = (env: env) => env.TASK_ROUTING_STATE_PATH || join(process.cwd(), 'storage', 'task-routing.json');

const empty_state = (): task_routing_state => ({ version: 1, preferences: {}, stats: {}, updated: 0 });

const read_outcome = (value: unknown): task_outcome | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const times = Array.isArray(item.failureTimes) ? item.failureTimes.map(Number).filter(Number.isFinite).filter(at => at > 0).slice(-20) : [];
  return {
    successes: finite_nonnegative(item.successes),
    failures: finite_nonnegative(item.failures),
    consecutiveFailures: finite_nonnegative(item.consecutiveFailures),
    lastSuccessAt: finite_nonnegative(item.lastSuccessAt),
    lastFailureAt: finite_nonnegative(item.lastFailureAt),
    failureTimes: times
  };
};

export const read_task_state = (env: env = process.env): task_routing_state => {
  let raw: string;
  try { raw = readFileSync(state_path(env), 'utf8'); } catch { return empty_state(); }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return empty_state(); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty_state();
  const root = parsed as Record<string, unknown>, state = empty_state();
  if (root.preferences && typeof root.preferences === 'object' && !Array.isArray(root.preferences)) {
    for (const [task, value] of Object.entries(root.preferences as Record<string, unknown>)) {
      if (!is_task(task) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      const provider = clean_name((value as Record<string, unknown>).provider), model = clean_name((value as Record<string, unknown>).model);
      if (provider && model) state.preferences[task] = { provider, model };
    }
  }
  if (root.stats && typeof root.stats === 'object' && !Array.isArray(root.stats)) {
    for (const [task, providers] of Object.entries(root.stats as Record<string, unknown>)) {
      if (!is_task(task) || !providers || typeof providers !== 'object' || Array.isArray(providers)) continue;
      const stats: Record<string, Record<string, task_outcome>> = {};
      for (const [provider, models] of Object.entries(providers as Record<string, unknown>)) {
        const provider_id = clean_name(provider);
        if (!provider_id || !models || typeof models !== 'object' || Array.isArray(models)) continue;
        const entries: Record<string, task_outcome> = {};
        for (const [model, value] of Object.entries(models as Record<string, unknown>)) {
          const model_id = clean_name(model), outcome = read_outcome(value);
          if (model_id && outcome) entries[model_id] = outcome;
        }
        if (Object.keys(entries).length) stats[provider_id] = entries;
      }
      if (Object.keys(stats).length) state.stats[task] = stats;
    }
  }
  state.updated = finite_nonnegative(root.updated);
  return state;
};

export const write_task_state = (state: task_routing_state, env: env = process.env) => {
  const file = state_path(env), dir = dirname(file);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
};

export const save_task_preference = (task: task_id, preference: task_preference | null, env: env = process.env, now = Date.now()) => {
  const state = read_task_state(env);
  if (preference) state.preferences[task] = { provider: preference.provider, model: preference.model };
  else delete state.preferences[task];
  state.updated = now;
  write_task_state(state, env);
  return state;
};

export const record_task_outcome = (task: task_id, provider: string, model: string, success: boolean, env: env = process.env, now = Date.now()) => {
  const state = read_task_state(env);
  const providers = state.stats[task] ||= {};
  const models = providers[provider] ||= {};
  const current = models[model] || { successes: 0, failures: 0, consecutiveFailures: 0, lastSuccessAt: 0, lastFailureAt: 0, failureTimes: [] };
  if (success) {
    current.successes += 1;
    current.consecutiveFailures = 0;
    current.lastSuccessAt = now;
  } else {
    current.failures += 1;
    current.consecutiveFailures += 1;
    current.lastFailureAt = now;
    current.failureTimes = [...current.failureTimes, now].slice(-20);
  }
  models[model] = current;
  providers[provider] = models;
  state.stats[task] = providers;
  state.updated = now;
  write_task_state(state, env);
  return current;
};
