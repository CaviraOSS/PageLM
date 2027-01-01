import { generate_with } from '../llm/index.ts';
import { record_task_outcome } from '../llm/task-state.ts';
import type { usage_metrics } from '../llm/response.ts';
import { normalize_provider } from '../llm/registry.ts';
import { build_runtime_env } from './credentials.ts';
import { provider_circuit, record_provider_result } from './health.ts';
import { check_budget, record_spend, TASK_CATEGORIES, type budget_action, type task_category } from './policy.ts';
import { build_cache_key, cache_lookup, cache_store, hash_prompt, sources_fingerprint, type source_ref } from './cache.ts';
import { reorder_for_downgrade, resolve_candidates, RouteError, type route_candidate } from './routing.ts';
import { sanitize_error_text } from './crypto.ts';

export type env = Record<string, string | undefined>;

export type execute_request = {
  owner: string;
  task?: task_category;
  prompt: string;
  topic: string;
  history?: { role: string; content: string }[];
  schema?: Record<string, unknown>;
  provider?: string;
  model?: string;
  sensitivity?: 'normal' | 'sensitive' | 'high';
  source_refs?: source_ref[];
  use_cache?: boolean;
  signal?: AbortSignal;
  env?: env;
  on_token?: (text: string) => void;
  requires?: { structured_json?: boolean; tool_calling?: boolean; vision?: boolean };
};

export type execute_result = {
  content: string;
  provider: string;
  provider_label: string;
  model: string;
  cached: boolean;
  cache_key: string | null;
  cache_age_ms: number | null;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  fallback_from: Array<{ provider: string; model: string; reason: string }>;
  budget: {
    action: budget_action | 'allow' | 'cached';
    warning: string | null;
    downgraded: boolean;
    spent_usd?: number;
    cap_usd?: number;
    percent?: number;
  };
  route_reason: string;
  created_at: number;
};

export class BudgetExceededError extends Error {
  readonly code = 'budget_exceeded';
  readonly status = 402;
  constructor(message: string, readonly budget: Record<string, unknown>) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}

export class ProviderRoutingError extends Error {
  readonly code = 'provider_routing_failed';
  readonly status = 502;
  constructor(message: string, readonly attempts: Array<{ provider: string; model: string; reason: string }>) {
    super(message);
    this.name = 'ProviderRoutingError';
  }
}

const estimate_tokens = (text: string) => Math.max(1, Math.ceil((text || '').length / 4));
const round_usd = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

const estimate_candidate_cost = (candidate: route_candidate, input_tokens: number, output_tokens: number) => {
  if (candidate.local) return 0;
  const rate = candidate.capabilities.cost;
  return round_usd((input_tokens / 1_000_000) * rate.input_per_million_usd + (output_tokens / 1_000_000) * rate.output_per_million_usd);
};

const safe_task = (task: unknown): task_category =>
  TASK_CATEGORIES.includes(task as task_category) ? task as task_category : 'chat';

const task_outcome_key = (task: task_category): 'notes' | 'study' | null => {
  if (task === 'smartnotes') return 'notes';
  if (task === 'exams' || task === 'study' || task === 'research' || task === 'automation') return 'study';
  return null;
};

const abort_reason = (signal: AbortSignal) => {
  if (signal.reason instanceof Error) return signal.reason;
  const error = new Error('request aborted');
  error.name = 'AbortError';
  return error;
};

export const execute_text = async (request: execute_request): Promise<execute_result> => {
  const env = request.env ?? process.env;
  const runtime = build_runtime_env(env);
  const task = safe_task(request.task);
  const owner = (request.owner || 'local').slice(0, 128);
  const history = request.history || [];
  const promptHash = hash_prompt({ prompt: request.prompt, topic: request.topic, history, schema: request.schema, task });
  const sourceFingerprint = sources_fingerprint(request.source_refs);

  let resolved: ReturnType<typeof resolve_candidates>;
  try {
    resolved = resolve_candidates({
      task,
      provider: request.provider,
      model: request.model,
      sensitivity: request.sensitivity,
      requires: request.requires,
      env,
      policy: undefined
    });
  } catch (err) {
    if (err instanceof RouteError) throw err;
    throw new RouteError(sanitize_error_text(err, 'could not resolve model route'), 500);
  }
  let { policy, candidates } = resolved;
  if (!candidates.length) throw new RouteError('no model candidate is available', 409);

  const primary = candidates[0];
  const modelDescriptor = request.provider && request.model
    ? `${normalize_provider(request.provider)}:${request.model.trim()}`
    : `${primary.provider}:${primary.model}`;
  const cacheKey = build_cache_key({ owner, model: modelDescriptor, prompt_hash: promptHash, sources_fingerprint: sourceFingerprint });
  const cacheAllowed = policy.cache.enabled && request.use_cache !== false && typeof request.on_token !== 'function';

  if (cacheAllowed) {
    const hit = cache_lookup({ key: cacheKey, owner, env, now: Date.now() });
    if (hit) {
      return {
        content: hit.content,
        provider: hit.provider,
        provider_label: primary.provider_label,
        model: hit.model,
        cached: true,
        cache_key: cacheKey,
        cache_age_ms: Math.max(0, Date.now() - hit.created_at),
        latency_ms: 0,
        input_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        estimated_cost_usd: 0,
        fallback_from: [],
        budget: { action: 'cached', warning: null, downgraded: false },
        route_reason: 'privacy- and revision-aware response cache hit',
        created_at: hit.created_at
      };
    }
  }

  const inputEstimate = estimate_tokens([request.prompt, request.topic, ...history.map(item => `${item.role}: ${item.content}`)].join('\n'));
  const outputEstimate = request.schema ? 900 : 700;
  const budgetDecision = check_budget({
    owner,
    task,
    estimated_cost_usd: estimate_candidate_cost(primary, inputEstimate, outputEstimate)
  }, env);
  if (!budgetDecision.allowed) {
    throw new BudgetExceededError(budgetDecision.reason || `${task} spending budget reached`, budgetDecision as unknown as Record<string, unknown>);
  }
  let downgraded = false;
  if (budgetDecision.downgrade) {
    const reordered = reorder_for_downgrade(candidates);
    if (reordered[0] && `${reordered[0].provider}:${reordered[0].model}` !== `${candidates[0].provider}:${candidates[0].model}`) downgraded = true;
    candidates = reordered;
  }

  let attemptPool = candidates.slice(0, Math.max(1, policy.max_fallbacks + 1));
  if (attemptPool.every(candidate => provider_circuit(candidate.provider, candidate.model, env).open)) {
    attemptPool = [candidates[0]];
  } else {
    attemptPool = attemptPool.filter(candidate => !provider_circuit(candidate.provider, candidate.model, env).open);
  }

  const attempts: Array<{ provider: string; model: string; reason: string }> = [];
  for (const candidate of attemptPool) {
    if (request.signal?.aborted) throw abort_reason(request.signal);
    const started = Date.now();
    let captured: usage_metrics | undefined;
    try {
      const content = await generate_with(
        candidate.provider,
        candidate.model,
        request.prompt,
        request.topic,
        runtime,
        history,
        request.schema,
        request.signal,
        request.on_token,
        usage => {
          captured = { ...captured, ...usage };
        }
      );
      if (request.signal?.aborted) throw abort_reason(request.signal);
      const latency = Date.now() - started;
      const inputTokens = captured?.input_tokens ?? inputEstimate;
      const outputTokens = captured?.output_tokens ?? estimate_tokens(content);
      const totalTokens = captured?.total_tokens ?? inputTokens + outputTokens;
      const cost = estimate_candidate_cost(candidate, inputTokens, outputTokens);
      record_provider_result({ provider: candidate.provider, model: candidate.model, ok: true, latencyMs: latency }, env);
      try {
        record_spend({ owner, task, provider: candidate.provider, model: candidate.model, cost_usd: cost, input_tokens: inputTokens, output_tokens: outputTokens, source: request.schema ? 'structured' : 'generation' }, env);
      } catch { /* spend ledger telemetry must not fail a paid generation */ }
      const outcomeKey = task_outcome_key(task);
      if (outcomeKey) {
        try { record_task_outcome(outcomeKey, candidate.provider, candidate.model, true, env); } catch { /* best-effort */ }
      }
      if (cacheAllowed && content) {
        try {
          cache_store({
            key: cacheKey,
            owner,
            provider: candidate.provider,
            model: candidate.model,
            task,
            prompt_hash: promptHash,
            sources_fingerprint: sourceFingerprint,
            content,
            ttl_seconds: policy.cache.ttl_seconds,
            max_entries: policy.cache.max_entries,
            env
          });
        } catch { /* cache failure must not fail generation */ }
      }
      return {
        content,
        provider: candidate.provider,
        provider_label: candidate.provider_label,
        model: candidate.model,
        cached: false,
        cache_key: cacheAllowed ? cacheKey : null,
        cache_age_ms: null,
        latency_ms: latency,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        total_tokens: totalTokens,
        estimated_cost_usd: cost,
        fallback_from: attempts,
        budget: {
          action: budgetDecision.action,
          warning: budgetDecision.warning,
          downgraded,
          spent_usd: budgetDecision.spent_usd,
          cap_usd: budgetDecision.cap_usd,
          percent: budgetDecision.percent
        },
        route_reason: candidate.reason,
        created_at: Date.now()
      };
    } catch (err) {
      if (request.signal?.aborted) throw abort_reason(request.signal);
      const latency = Date.now() - started;
      const reason = sanitize_error_text(err, 'provider request failed');
      record_provider_result({ provider: candidate.provider, model: candidate.model, ok: false, latencyMs: latency, error: reason }, env);
      const outcomeKey = task_outcome_key(task);
      if (outcomeKey) {
        try { record_task_outcome(outcomeKey, candidate.provider, candidate.model, false, env); } catch { /* best-effort */ }
      }
      attempts.push({ provider: candidate.provider, model: candidate.model, reason });
    }
  }
  const detail = attempts.length ? ` Tried ${attempts.map(item => `${item.provider}/${item.model} (${item.reason})`).join('; ')}.` : '';
  throw new ProviderRoutingError(`No model completed the request.${detail}`, attempts);
};
