import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { list_models, provider_summaries } from '../llm/models.ts';
import { provider_label } from '../llm/registry.ts';
import { build_runtime_env } from './credentials.ts';
import { sanitize_error_text } from './crypto.ts';

export type env = Record<string, string | undefined>;

export type health_sample = { ok: boolean; at: number; latency_ms: number };
export type model_health = {
  consecutive_failures: number;
  total_failures: number;
  total_successes: number;
  last_failure_at: number;
  last_success_at: number;
  last_latency_ms: number;
  last_error?: string;
  latency_sum: number;
  latency_count: number;
  circuit_open_until: number;
  samples: health_sample[];
};
type health_file = { version: 1; providers: Record<string, Record<string, model_health>>; updated: number };

export type circuit_state = {
  open: boolean;
  retry_at: number | null;
  consecutive_failures: number;
  error_rate: number;
  avg_latency_ms: number | null;
  score: number;
  status: 'healthy' | 'degraded' | 'down' | 'cooling' | 'unknown';
};

const health_path = (env: env) => env.PAGELM_PROVIDER_HEALTH_PATH ? resolve(env.PAGELM_PROVIDER_HEALTH_PATH) : join(process.cwd(), 'storage', 'provider-health.json');

const empty_health = (): health_file => ({ version: 1, providers: {}, updated: 0 });

const clean_health = (raw: unknown): health_file => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty_health();
  const root = raw as Record<string, unknown>;
  const result = empty_health();
  result.updated = Number.isFinite(Number(root.updated)) ? Number(root.updated) : 0;
  if (!root.providers || typeof root.providers !== 'object' || Array.isArray(root.providers)) return result;
  for (const [provider, models] of Object.entries(root.providers as Record<string, unknown>)) {
    if (!models || typeof models !== 'object' || Array.isArray(models)) continue;
    for (const [model, value] of Object.entries(models as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const item = value as Record<string, unknown>;
      const samples = Array.isArray(item.samples) ? item.samples
        .filter(sample => sample && typeof sample === 'object')
        .slice(-20)
        .map(sample => ({
          ok: Boolean((sample as Record<string, unknown>).ok),
          at: Number((sample as Record<string, unknown>).at) || 0,
          latency_ms: Math.max(0, Number((sample as Record<string, unknown>).latency_ms) || 0)
        })) : [];
      const entry: model_health = {
        consecutive_failures: Math.max(0, Math.floor(Number(item.consecutive_failures) || 0)),
        total_failures: Math.max(0, Math.floor(Number(item.total_failures) || 0)),
        total_successes: Math.max(0, Math.floor(Number(item.total_successes) || 0)),
        last_failure_at: Math.max(0, Number(item.last_failure_at) || 0),
        last_success_at: Math.max(0, Number(item.last_success_at) || 0),
        last_latency_ms: Math.max(0, Number(item.last_latency_ms) || 0),
        latency_sum: Math.max(0, Number(item.latency_sum) || 0),
        latency_count: Math.max(0, Math.floor(Number(item.latency_count) || 0)),
        circuit_open_until: Math.max(0, Number(item.circuit_open_until) || 0),
        samples
      };
      if (typeof item.last_error === 'string' && item.last_error.trim()) entry.last_error = sanitize_error_text(item.last_error);
      result.providers[provider] ||= {};
      result.providers[provider][model] = entry;
    }
  }
  return result;
};

export const read_provider_health = (env: env = process.env): health_file => {
  try {
    return clean_health(JSON.parse(readFileSync(health_path(env), 'utf8')));
  } catch {
    return empty_health();
  }
};

const write_provider_health = (data: health_file, env: env) => {
  const file = health_path(env);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
};

const model_key = (model?: string) => (model && model.trim() ? model.trim().slice(0, 200) : 'default');

const empty_model_health = (): model_health => ({
  consecutive_failures: 0, total_failures: 0, total_successes: 0,
  last_failure_at: 0, last_success_at: 0, last_latency_ms: 0,
  latency_sum: 0, latency_count: 0, circuit_open_until: 0, samples: []
});

const compute_circuit = (entry: model_health | undefined, now: number): circuit_state => {
  if (!entry) return { open: false, retry_at: null, consecutive_failures: 0, error_rate: 0, avg_latency_ms: null, score: 60, status: 'unknown' };
  const open = entry.circuit_open_until > now;
  const samples = entry.samples;
  const failures = samples.filter(sample => !sample.ok).length;
  const successes = samples.length - failures;
  const error_rate = samples.length ? failures / samples.length : 0;
  // Laplace smoothing avoids one bad request permanently poisoning a fresh model.
  const reliability = (3 + successes) / (4 + sources_total(samples, entry));
  const avg_latency_ms = entry.latency_count > 0 ? Math.round(entry.latency_sum / entry.latency_count) : entry.last_latency_ms || null;
  const latency_score = avg_latency_ms === null ? 20 : Math.max(0, 20 - Math.min(20, avg_latency_ms / 500));
  const score = Math.max(0, Math.min(100, Math.round(reliability * 75 + latency_score)));
  const status: circuit_state['status'] = open ? 'cooling' : entry.consecutive_failures >= 2 || error_rate >= 0.5 ? 'degraded' : successes > 0 || entry.total_successes > 0 ? 'healthy' : 'unknown';
  return {
    open,
    retry_at: open ? entry.circuit_open_until : null,
    consecutive_failures: entry.consecutive_failures,
    error_rate: Math.round(error_rate * 1000) / 1000,
    avg_latency_ms,
    score,
    status
  };
};

const sources_total = (samples: health_sample[], entry: model_health) => samples.length || Math.min(20, entry.total_successes + entry.total_failures);

export const record_provider_result = (input: { provider: string; model?: string; ok: boolean; latencyMs: number; error?: unknown }, env: env = process.env, now = Date.now()): model_health => {
  const data = read_provider_health(env);
  const model = model_key(input.model);
  data.providers[input.provider] ||= {};
  const current = data.providers[input.provider][model] || empty_model_health();
  const latency = Math.max(0, Math.round(Number(input.latencyMs) || 0));
  current.samples = [...current.samples, { ok: input.ok, at: now, latency_ms: latency }].slice(-20);
  current.last_latency_ms = latency;
  if (input.ok) {
    current.total_successes += 1;
    current.consecutive_failures = 0;
    current.last_success_at = now;
    current.latency_sum += latency;
    current.latency_count += 1;
    current.circuit_open_until = 0;
    delete current.last_error;
  } else {
    current.total_failures += 1;
    current.consecutive_failures += 1;
    current.last_failure_at = now;
    current.last_error = sanitize_error_text(input.error, 'provider request failed');
    if (current.consecutive_failures >= 3) {
      const cooldown = Math.min(10 * 60000, 60000 * 2 ** (current.consecutive_failures - 3));
      current.circuit_open_until = now + cooldown;
    }
  }
  data.providers[input.provider][model] = current;
  data.updated = now;
  write_provider_health(data, env);
  return current;
};

export const provider_circuit = (provider: string, model?: string, env: env = process.env, now = Date.now()): circuit_state => {
  const data = read_provider_health(env);
  const models = data.providers[provider];
  if (!models) return compute_circuit(undefined, now);
  const exact = models[model_key(model)];
  if (exact) return compute_circuit(exact, now);
  const entries = Object.values(models);
  if (entries.length === 1) return compute_circuit(entries[0], now);
  const merged = empty_model_health();
  for (const entry of entries) {
    merged.consecutive_failures = Math.max(merged.consecutive_failures, entry.consecutive_failures);
    merged.total_successes += entry.total_successes;
    merged.total_failures += entry.total_failures;
    merged.last_success_at = Math.max(merged.last_success_at, entry.last_success_at);
    merged.last_failure_at = Math.max(merged.last_failure_at, entry.last_failure_at);
    merged.circuit_open_until = Math.max(merged.circuit_open_until, entry.circuit_open_until);
    merged.samples = [...merged.samples, ...entry.samples].slice(-20);
  }
  return compute_circuit(merged, now);
};

export const reset_provider_health = (provider?: string, env: env = process.env) => {
  const data = read_provider_health(env);
  if (provider) delete data.providers[provider];
  else data.providers = {};
  data.updated = Date.now();
  write_provider_health(data, env);
  return { reset: provider || 'all', updated: data.updated };
};

export const ping_provider = async (provider_input: string, env: env = process.env, signal?: AbortSignal) => {
  const runtime = build_runtime_env(env);
  const summaries = provider_summaries(runtime);
  const summary = summaries.providers.find(item => item.id === provider_input);
  if (!summary) return { provider: provider_input, label: provider_label(provider_input), ok: false, latency_ms: 0, configured: false, error: 'unsupported model provider', checked_at: Date.now() };
  if (!summary.configured) {
    return { provider: summary.id, label: summary.label, ok: false, latency_ms: 0, configured: false, error: 'provider is not configured', checked_at: Date.now() };
  }
  const started = Date.now();
  const timeout = AbortSignal.timeout(8000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const result = await list_models(summary.id, runtime, combined);
    const latency = Date.now() - started;
    record_provider_result({ provider: summary.id, model: summary.defaultModel || undefined, ok: true, latencyMs: latency }, env);
    return {
      provider: summary.id,
      label: summary.label,
      ok: true,
      latency_ms: latency,
      configured: true,
      models: result.models.length,
      remote_error: result.remoteError ? sanitize_error_text(result.remoteError) : null,
      checked_at: Date.now()
    };
  } catch (err) {
    const latency = Date.now() - started;
    const message = sanitize_error_text(err, 'health check failed');
    record_provider_result({ provider: summary.id, model: summary.defaultModel || undefined, ok: false, latencyMs: latency, error: message }, env);
    return { provider: summary.id, label: summary.label, ok: false, latency_ms: latency, configured: true, error: message, checked_at: Date.now() };
  }
};

export const ping_all_providers = async (env: env = process.env, signal?: AbortSignal) => {
  const runtime = build_runtime_env(env);
  const configured = provider_summaries(runtime).providers.filter(provider => provider.configured);
  const results = await Promise.all(configured.map(provider => ping_provider(provider.id, env, signal)));
  return { checked_at: Date.now(), results };
};

export const provider_health_snapshot = (env: env = process.env, now = Date.now()) => {
  const runtime = build_runtime_env(env);
  const data = read_provider_health(env);
  const summary = provider_summaries(runtime);
  const providers = summary.providers.map(provider => {
    const models = data.providers[provider.id] || {};
    const entries = Object.entries(models).map(([model, entry]) => ({
      model,
      ...compute_circuit(entry, now),
      last_error: entry.last_error || null,
      last_success_at: entry.last_success_at || null,
      last_failure_at: entry.last_failure_at || null,
      total_successes: entry.total_successes,
      total_failures: entry.total_failures
    }));
    const aggregate = provider_circuit(provider.id, undefined, env, now);
    return {
      id: provider.id,
      label: provider_label(provider.id),
      configured: provider.configured,
      default_model: provider.defaultModel,
      ...aggregate,
      models: entries,
      last_checked_at: entries.reduce((latest, entry) => Math.max(latest, entry.last_success_at || 0, entry.last_failure_at || 0), 0) || null
    };
  });
  return {
    generated_at: now,
    active_provider: summary.activeProvider,
    active_model: summary.activeModel,
    configured_providers: providers.filter(provider => provider.configured).length,
    providers
  };
};
