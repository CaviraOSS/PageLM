import { provider_has, provider_label } from '../llm/registry.ts';
import { provider_summaries } from '../llm/models.ts';
import { env_list, read_model_config, runtime_state } from '../llm/state.ts';
import { normalize_provider, provider_manual_env_names } from '../llm/registry.ts';
import { build_runtime_env } from './credentials.ts';
import { detect_model_capabilities, type model_capabilities } from './capabilities.ts';
import { provider_circuit } from './health.ts';
import { read_policy, type env, type provider_policy, type task_category } from './policy.ts';

export type route_candidate = {
  provider: string;
  provider_label: string;
  model: string;
  local: boolean;
  hosted: boolean;
  score: number;
  reason: string;
  order: number;
  cost_per_million_usd: number;
  capabilities: model_capabilities;
  circuit: { open: boolean; status: string; score: number; retry_at: number | null };
  explicit: boolean;
  from_fallback: boolean;
};

export class RouteError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'RouteError';
  }
}

export type route_request = {
  task?: task_category;
  provider?: string;
  model?: string;
  sensitivity?: 'normal' | 'sensitive' | 'high';
  requires?: { structured_json?: boolean; tool_calling?: boolean; vision?: boolean };
  env?: env;
  now?: number;
  policy?: provider_policy;
};

const manual_models_for = (provider: string, env: env): string[] => {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const name = value.trim();
    if (!name || name.length > 200 || seen.has(name)) return;
    seen.add(name);
    found.push(name);
  };
  for (const model of runtime_state().manual[provider] || []) add(model);
  for (const name of provider_manual_env_names(provider)) for (const model of env_list(env[name])) add(model);
  for (const model of env_list(env.LLM_MANUAL_MODELS)) add(model);
  const config = read_model_config(env);
  for (const model of config.global) add(model);
  for (const model of config.providers[provider] || []) add(model);
  return found;
};

const sort_candidates = (candidates: route_candidate[]) => candidates.sort((a, b) => {
  if (b.score !== a.score) return b.score - a.score;
  if (a.cost_per_million_usd !== b.cost_per_million_usd) return a.cost_per_million_usd - b.cost_per_million_usd;
  if (a.local !== b.local) return a.local ? -1 : 1;
  if (a.order !== b.order) return a.order - b.order;
  return `${a.provider}:${a.model}`.localeCompare(`${b.provider}:${b.model}`);
});

export const resolve_candidates = (request: route_request = {}): { policy: provider_policy; candidates: route_candidate[]; filtered: Array<{ provider: string; model: string; reason: string }> } => {
  const env = request.env ?? process.env;
  const runtime = build_runtime_env(env);
  const policy = request.policy || read_policy(env);
  const task = request.task || 'chat';
  const now = request.now ?? Date.now();
  const summary = provider_summaries(runtime);
  const configured = new Map(summary.providers.filter(provider => provider.configured).map(provider => [provider.id, provider]));
  const filtered: Array<{ provider: string; model: string; reason: string }> = [];
  const candidates: route_candidate[] = [];
  const seen = new Set<string>();

  const fallbackIndex = new Map<string, number>();
  policy.fallback_order.forEach((entry, index) => {
    const key = `${entry.provider}:${entry.model || '*'}`;
    if (!fallbackIndex.has(key)) fallbackIndex.set(key, index);
  });

  const add_candidate = (providerId: string, model: string, explicit: boolean, fromFallback: boolean, fallbackPosition: number) => {
    const key = `${providerId}:${model}`;
    if (!model || seen.has(key)) return;
    seen.add(key);
    const capabilities = detect_model_capabilities({ provider: providerId, model }, runtime);
    const treatLocal = capabilities.local || policy.hybrid.local_providers.includes(providerId);
    const effective: model_capabilities = treatLocal === capabilities.local ? capabilities : {
      ...capabilities,
      local: treatLocal,
      hosted: !treatLocal,
      capabilities: capabilities.capabilities.map(flag => flag === 'local' ? (treatLocal ? 'local' : 'hosted') : flag === 'hosted' ? (treatLocal ? 'local' : 'hosted') : flag)
    };
    if (!explicit && !fromFallback) {
      if (task === 'embeddings') {
        if (effective.kind !== 'embedding' && !/embed/i.test(model)) {
          filtered.push({ provider: providerId, model, reason: 'not an embedding model' });
          return;
        }
      } else if (effective.kind !== 'text') {
        filtered.push({ provider: providerId, model, reason: `model kind ${effective.kind} is not text-capable` });
        return;
      }
    }
    if (request.requires?.structured_json && !effective.structured_json) { filtered.push({ provider: providerId, model, reason: 'missing structured JSON capability' }); return; }
    if (request.requires?.tool_calling && !effective.tool_calling) { filtered.push({ provider: providerId, model, reason: 'missing tool calling capability' }); return; }
    if (request.requires?.vision && !effective.vision) { filtered.push({ provider: providerId, model, reason: 'missing vision capability' }); return; }

    const privacyLock = policy.hybrid.mode === 'privacy_lock';
    const sensitiveLocal = (request.sensitivity === 'high' || request.sensitivity === 'sensitive') && policy.hybrid.sensitive_tasks_local;
    if ((privacyLock || sensitiveLocal) && !effective.local) {
      filtered.push({ provider: providerId, model, reason: privacyLock ? 'privacy lock requires local inference' : 'sensitive task requires local inference' });
      return;
    }

    const circuit = provider_circuit(providerId, model, env, now);
    const averageCost = effective.local ? 0 : (effective.cost.input_per_million_usd * 0.7 + effective.cost.output_per_million_usd * 0.3);
    let score = 40 + circuit.score * 0.35;
    const reasons: string[] = [];
    let order = 100;
    if (explicit) { score = 1000; reasons.push('explicit model selection'); order = 0; }
    else if (fromFallback) { score = 400 - fallbackPosition * 5; reasons.push(`fallback chain #${fallbackPosition + 1}`); order = fallbackPosition; }
    else {
      if (effective.local) { score += policy.hybrid.mode === 'cloud_first' ? 4 : 12; reasons.push('local endpoint'); }
      if (policy.hybrid.mode === 'local_first' && effective.local) { score += 25; reasons.push('local-first policy'); }
      if (policy.hybrid.mode === 'cloud_first' && !effective.local) { score += 25; reasons.push('cloud-first policy'); }
      if (task === 'embeddings' && policy.hybrid.embeddings_local && effective.local) { score += 20; reasons.push('embeddings local policy'); }
      if (policy.cost_aware) {
        const costScore = effective.local ? 25 : Math.max(0, 25 - Math.min(25, averageCost * 3));
        score += costScore;
        reasons.push(effective.local ? 'zero marginal cost' : `cost-aware ($${(effective.cost.input_per_million_usd + effective.cost.output_per_million_usd) / 2}/M avg)`);
      }
      if (!effective.local && policy.hybrid.mode === 'auto' && task !== 'embeddings') {
        // Complex synthesis may burst to hosted models when they outrank local reliability.
        if (/deep|complex|research|reason/i.test(`${request.provider || ''} ${request.model || ''} ${task}`)) score += 5;
      }
    }
    if (circuit.open) { score -= 60; reasons.push('circuit open'); }
    if (circuit.status === 'degraded') { score -= 15; reasons.push('degraded reliability'); }
    if (!reasons.length) reasons.push('configured provider');
    candidates.push({
      provider: providerId,
      provider_label: provider_label(providerId),
      model,
      local: effective.local,
      hosted: !effective.local,
      score: Math.round(score * 10) / 10,
      reason: reasons.join(' · '),
      order,
      cost_per_million_usd: Math.round(averageCost * 1_000_000) / 1_000_000,
      capabilities: effective,
      circuit: { open: circuit.open, status: circuit.status, score: circuit.score, retry_at: circuit.retry_at },
      explicit,
      from_fallback: fromFallback
    });
  };

  if (request.provider) {
    const provider = normalize_provider(request.provider);
    if (!provider_has(provider)) throw new RouteError('unsupported model provider');
    const info = configured.get(provider);
    if (!info) throw new RouteError(`provider is not configured: ${provider}`);
    const model = request.model?.trim() || info.defaultModel || '';
    if (!model) throw new RouteError('model is required for the selected provider');
    add_candidate(provider, model, true, false, 0);
  }

  for (const entry of policy.fallback_order) {
    const provider = normalize_provider(entry.provider);
    if (!provider_has(provider)) { filtered.push({ provider, model: entry.model || '*', reason: 'unsupported provider' }); continue; }
    const info = configured.get(provider);
    if (!info) { filtered.push({ provider, model: entry.model || '*', reason: 'provider is not configured' }); continue; }
    const model = entry.model?.trim() || info.defaultModel || '';
    if (!model) { filtered.push({ provider, model: '*', reason: 'provider has no default model' }); continue; }
    add_candidate(provider, model, false, true, fallbackIndex.get(`${provider}:${entry.model || '*'}`) ?? fallbackIndex.get(`${provider}:*`) ?? 99);
  }

  for (const info of configured.values()) {
    const models: string[] = [];
    if (info.defaultModel) models.push(info.defaultModel);
    for (const model of manual_models_for(info.id, runtime)) models.push(model);
    for (const model of models.slice(0, 4)) add_candidate(info.id, model, false, false, 50);
  }

  if (!candidates.length) {
    const localRequired = policy.hybrid.mode === 'privacy_lock' || ((request.sensitivity === 'high' || request.sensitivity === 'sensitive') && policy.hybrid.sensitive_tasks_local);
    if (localRequired) throw new RouteError('no local model is configured for the privacy policy; configure Ollama, LM Studio, or a loopback provider', 409);
    if (!configured.size) throw new RouteError('no provider is configured; add a provider or credential first', 409);
    throw new RouteError('no configured model matches this task', 409);
  }

  sort_candidates(candidates);
  return { policy, candidates, filtered };
};

export const preview_routing = (request: route_request = {}) => {
  const { policy, candidates, filtered } = resolve_candidates(request);
  return {
    task: request.task || 'chat',
    generated_at: Date.now(),
    policy: {
      fallback_order: policy.fallback_order,
      max_fallbacks: policy.max_fallbacks,
      cost_aware: policy.cost_aware,
      hybrid: policy.hybrid,
      cache: policy.cache,
      budgets: { ...policy.budgets }
    },
    candidates: candidates.map(candidate => ({
      provider: candidate.provider,
      provider_label: candidate.provider_label,
      model: candidate.model,
      local: candidate.local,
      hosted: candidate.hosted,
      score: candidate.score,
      reason: candidate.reason,
      cost_per_million_usd: candidate.cost_per_million_usd,
      circuit: candidate.circuit,
      capabilities: candidate.capabilities.capabilities,
      context_window: candidate.capabilities.context_window
    })),
    filtered
  };
};

export const reorder_for_downgrade = (candidates: route_candidate[]): route_candidate[] => [...candidates].sort((a, b) => {
  if (a.local !== b.local) return a.local ? -1 : 1;
  if (a.cost_per_million_usd !== b.cost_per_million_usd) return a.cost_per_million_usd - b.cost_per_million_usd;
  return b.score - a.score;
});
