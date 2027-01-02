import { randomUUID } from 'node:crypto';
import { generate_with } from '../llm/index.ts';
import { provider_has, provider_label, normalize_provider } from '../llm/registry.ts';
import { provider_summaries } from '../llm/models.ts';
import type { usage_metrics } from '../llm/response.ts';
import { open_ecosystem_db } from '../ecosystem/db.ts';
import { build_runtime_env } from './credentials.ts';
import { detect_model_capabilities } from './capabilities.ts';
import { record_provider_result } from './health.ts';
import { record_spend, TASK_CATEGORIES, type task_category } from './policy.ts';
import { sanitize_error_text } from './crypto.ts';

export type env = Record<string, string | undefined>;

export type benchmark_model_input = { provider: string; model: string };

export type benchmark_quality = { score: number; label: 'excellent' | 'good' | 'fair' | 'poor'; notes: string[] };

export type benchmark_result = {
  provider: string;
  provider_label: string;
  model: string;
  ok: boolean;
  content: string | null;
  error: string | null;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  local: boolean;
  quality: benchmark_quality;
  capabilities: string[];
  context_window: number;
};

export type benchmark_run = {
  id: string;
  owner: string;
  ran_at: number;
  task: string;
  prompt_preview: string;
  results: benchmark_result[];
  winner: { provider: string; model: string; score: number; latency_ms: number } | null;
  summary: {
    models: number;
    succeeded: number;
    failed: number;
    fastest: { provider: string; model: string; latency_ms: number } | null;
    cheapest: { provider: string; model: string; estimated_cost_usd: number } | null;
    best_quality: { provider: string; model: string; score: number } | null;
  };
};

export class BenchmarkError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'BenchmarkError';
  }
}

const estimate_tokens = (text: string) => Math.max(1, Math.ceil((text || '').length / 4));
const round_usd = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

const score_quality = (content: string, schema?: Record<string, unknown>): benchmark_quality => {
  const notes: string[] = [];
  const text = content.trim();
  if (!text) return { score: 0, label: 'poor', notes: ['empty response'] };
  let score = 35;
  if (text.length < 60) { score -= 10; notes.push('very short response'); } else { score += 10; }
  if (text.length > 16000) { score -= 5; notes.push('very long response'); }
  if (schema) {
    try {
      const cleaned = text.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object') { score += 25; notes.push('valid structured JSON'); }
      else { score -= 15; notes.push('JSON was not an object'); }
    } catch {
      score -= 20;
      notes.push('invalid structured JSON');
    }
  } else {
    if (/(^|\n)\s*(#{1,4}\s|[-*]\s|\d+[.)]\s)/.test(text)) { score += 10; notes.push('clear structure'); }
    else if (text.length >= 200) { score += 6; }
    if (/[.!?]\s*$/.test(text)) { score += 5; } else { notes.push('abrupt ending'); }
  }
  if (/\b(as an ai|i cannot|i can't help|i'm sorry, but|unable to assist|i won't)\b/i.test(text)) { score -= 25; notes.push('refusal language'); }
  const sentences = text.split(/[.!?]+/).map(item => item.trim().toLowerCase()).filter(item => item.length > 24);
  if (sentences.length >= 4) {
    const unique = new Set(sentences).size;
    if (unique / sentences.length < 0.6) { score -= 15; notes.push('repetitive output'); } else score += 5;
  }
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words >= 40 && words <= 4000) score += 6;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return { score: clamped, label: clamped >= 80 ? 'excellent' : clamped >= 60 ? 'good' : clamped >= 40 ? 'fair' : 'poor', notes };
};

const normalize_models = (raw: unknown): benchmark_model_input[] => {
  if (!Array.isArray(raw)) throw new BenchmarkError('provide 2 to 4 models to compare');
  const models: benchmark_model_input[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') throw new BenchmarkError('invalid model entry');
    const row = item as Record<string, unknown>;
    const provider = normalize_provider(typeof row.provider === 'string' ? row.provider : '');
    const model = typeof row.model === 'string' ? row.model.trim() : '';
    if (!provider || !provider_has(provider)) throw new BenchmarkError(`unsupported model provider: ${provider || 'unknown'}`);
    if (!model || model.length > 200 || /[\u0000-\u001f\u007f]/.test(model)) throw new BenchmarkError('invalid model id');
    const key = `${provider}:${model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    models.push({ provider, model });
  }
  if (models.length < 2 || models.length > 4) throw new BenchmarkError('provide 2 to 4 distinct models to compare');
  return models;
};

export const run_benchmark = async (input: {
  owner?: string;
  prompt?: unknown;
  topic?: unknown;
  schema?: unknown;
  task?: unknown;
  models?: unknown;
}, env: env = process.env, signal?: AbortSignal): Promise<benchmark_run> => {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  const topic = typeof input.topic === 'string' ? input.topic : prompt;
  if (!prompt && !topic) throw new BenchmarkError('a prompt is required');
  if (prompt.length > 100_000 || topic.length > 100_000) throw new BenchmarkError('prompt is too large');
  const schema = input.schema && typeof input.schema === 'object' && !Array.isArray(input.schema) ? input.schema as Record<string, unknown> : undefined;
  const task = (TASK_CATEGORIES.includes(input.task as task_category) ? input.task : 'chat') as task_category;
  const models = normalize_models(input.models);
  const runtime = build_runtime_env(env);
  const configured = new Map(provider_summaries(runtime).providers.map(provider => [provider.id, provider.configured]));
  const owner = (input.owner || 'local').slice(0, 128);
  const started = Date.now();
  const timeoutMs = Math.max(5000, Math.min(120000, Number(env.PAGELM_BENCHMARK_TIMEOUT_MS) || 45000));

  const results = await Promise.all(models.map(async (item): Promise<benchmark_result> => {
    const capabilities = detect_model_capabilities({ provider: item.provider, model: item.model }, runtime);
    if (!configured.get(item.provider)) {
      return {
        provider: item.provider, provider_label: provider_label(item.provider), model: item.model,
        ok: false, content: null, error: 'provider is not configured', latency_ms: 0,
        input_tokens: 0, output_tokens: 0, total_tokens: 0, estimated_cost_usd: 0,
        local: capabilities.local, quality: { score: 0, label: 'poor', notes: ['provider not configured'] },
        capabilities: capabilities.capabilities, context_window: capabilities.context_window
      };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('benchmark timeout')), timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const attemptStarted = Date.now();
    let captured: usage_metrics | undefined;
    try {
      const content = await generate_with(
        item.provider,
        item.model,
        prompt || 'Answer the study prompt clearly and accurately.',
        topic || prompt,
        runtime,
        [],
        schema,
        controller.signal,
        undefined,
        usage => { captured = { ...captured, ...usage }; }
      );
      const latency = Date.now() - attemptStarted;
      const inputTokens = captured?.input_tokens ?? estimate_tokens(prompt + topic);
      const outputTokens = captured?.output_tokens ?? estimate_tokens(content);
      const totalTokens = captured?.total_tokens ?? inputTokens + outputTokens;
      const rate = capabilities.cost;
      const cost = capabilities.local ? 0 : round_usd((inputTokens / 1_000_000) * rate.input_per_million_usd + (outputTokens / 1_000_000) * rate.output_per_million_usd);
      record_provider_result({ provider: item.provider, model: item.model, ok: true, latencyMs: latency }, env);
      try {
        record_spend({ owner, task, provider: item.provider, model: item.model, cost_usd: cost, input_tokens: inputTokens, output_tokens: outputTokens, source: 'benchmark' }, env);
      } catch { /* best-effort */ }
      return {
        provider: item.provider,
        provider_label: provider_label(item.provider),
        model: item.model,
        ok: true,
        content,
        error: null,
        latency_ms: latency,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        total_tokens: totalTokens,
        estimated_cost_usd: cost,
        local: capabilities.local,
        quality: score_quality(content, schema),
        capabilities: capabilities.capabilities,
        context_window: capabilities.context_window
      };
    } catch (err) {
      if (signal?.aborted) throw err instanceof Error ? err : new Error('aborted');
      const latency = Date.now() - attemptStarted;
      const message = sanitize_error_text(err, 'benchmark model failed');
      record_provider_result({ provider: item.provider, model: item.model, ok: false, latencyMs: latency, error: message }, env);
      return {
        provider: item.provider,
        provider_label: provider_label(item.provider),
        model: item.model,
        ok: false,
        content: null,
        error: message,
        latency_ms: latency,
        input_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        estimated_cost_usd: 0,
        local: capabilities.local,
        quality: { score: 0, label: 'poor', notes: ['request failed'] },
        capabilities: capabilities.capabilities,
        context_window: capabilities.context_window
      };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    }
  }));

  const succeeded = results.filter(result => result.ok);
  const ranked = [...succeeded].sort((a, b) => b.quality.score - a.quality.score || a.latency_ms - b.latency_ms);
  const fastest = [...succeeded].sort((a, b) => a.latency_ms - b.latency_ms)[0];
  const cheapest = [...succeeded].sort((a, b) => a.estimated_cost_usd - b.estimated_cost_usd)[0];
  const run: benchmark_run = {
    id: randomUUID(),
    owner,
    ran_at: started,
    task,
    prompt_preview: (prompt || topic).slice(0, 180),
    results,
    winner: ranked[0] ? { provider: ranked[0].provider, model: ranked[0].model, score: ranked[0].quality.score, latency_ms: ranked[0].latency_ms } : null,
    summary: {
      models: results.length,
      succeeded: succeeded.length,
      failed: results.length - succeeded.length,
      fastest: fastest ? { provider: fastest.provider, model: fastest.model, latency_ms: fastest.latency_ms } : null,
      cheapest: cheapest ? { provider: cheapest.provider, model: cheapest.model, estimated_cost_usd: cheapest.estimated_cost_usd } : null,
      best_quality: ranked[0] ? { provider: ranked[0].provider, model: ranked[0].model, score: ranked[0].quality.score } : null
    }
  };

  const db = open_ecosystem_db(env);
  try {
    db.prepare('insert into benchmark_runs (id, owner, at, task, prompt_preview, results_json) values (?, ?, ?, ?, ?, ?)')
      .run(run.id, owner, run.ran_at, run.task, run.prompt_preview, JSON.stringify({ results, winner: run.winner, summary: run.summary }));
    db.prepare('delete from benchmark_runs where owner = ? and id not in (select id from benchmark_runs where owner = ? order by at desc limit 30)').run(owner, owner);
  } finally {
    db.close();
  }
  return run;
};

export const list_benchmark_runs = (owner: string, env: env = process.env, limit = 10) => {
  const db = open_ecosystem_db(env);
  try {
    const rows = db.prepare('select id, owner, at, task, prompt_preview, results_json from benchmark_runs where owner = ? order by at desc limit ?').all(owner.slice(0, 128), Math.max(1, Math.min(30, limit))) as Array<Record<string, unknown>>;
    return rows.map(row => {
      let stored: Record<string, unknown> = {};
      try { stored = JSON.parse(String(row.results_json || '{}')) as Record<string, unknown>; } catch { stored = {}; }
      return {
        id: String(row.id),
        ran_at: Number(row.at),
        task: String(row.task),
        prompt_preview: String(row.prompt_preview),
        winner: stored.winner ?? null,
        summary: stored.summary ?? null,
        results: Array.isArray(stored.results) ? stored.results : []
      };
    });
  } finally {
    db.close();
  }
};
