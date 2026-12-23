import { createHash } from 'node:crypto';
import { generate_with, provider_manual_env_names, provider_settings } from './index.ts';
import { list_models, provider_summaries } from './models.ts';
import { env_list, runtime_state, type env } from './state.ts';
import { read_task_state, record_task_outcome, task_ids, type task_id, type task_preference, type task_outcome } from './task-state.ts';
import { generate_image_with, image_adapter, type generated_image } from '../images/index.ts';
import { web_research_enabled } from '../../modules/web/research.ts';

export { task_ids, type task_id };

export type model_kind = 'text' | 'image' | 'embedding' | 'audio' | 'video' | 'moderation' | 'unknown';
export type model_family = 'claude' | 'gpt' | 'gemini' | 'qwen' | 'deepseek' | 'glm' | 'kimi' | 'grok' | 'minimax' | 'llama' | 'mistral' | 'gemma' | 'phi' | 'unknown';
export type model_tier = 'flagship' | 'strong' | 'mid' | 'lean' | 'unknown';
export type model_class = {
  kind: model_kind;
  family: model_family;
  tier: model_tier;
  features: { code: boolean; vision: boolean; reasoning: boolean; fast: boolean };
};

export const classify_model = (id: string): model_class => {
  const lower = id.toLowerCase();
  const token = (value: string) => new RegExp(`(^|[/_.-])${value}([/_.-]|$)`).test(lower);
  const code = token('code') || token('coder') || token('coding');
  const lean = ['mini', 'nano', 'tiny', 'lite', 'haiku', 'instant', 'small', 'flash', 'turbo', 'fast'].some(token) || /\b(?:[1-9]|1[0-9]|2[0-9]|3[0-9])b\b/.test(lower);
  const flagship = ['opus', 'ultra', 'max', 'pro'].some(token) || /gpt-6|gpt-5\.(?:4|5)|sonnet|fable|grok-4|o[34]-pro|imagen-[34]|gpt-image-2/.test(lower);
  const strong = ['plus', 'sonnet'].some(token) || /kimi-k3|glm-5/.test(lower);
  const tier: model_tier = lean ? 'lean' : flagship ? 'flagship' : strong ? 'strong' : 'mid';
  const family = ((): model_family => {
    if (/claude|fable/.test(lower)) return 'claude';
    if (/gpt|(^|[/_.-])o[134]([/_.-]|$)|codex/.test(lower)) return 'gpt';
    if (/gemini/.test(lower)) return 'gemini';
    if (/qwen/.test(lower)) return 'qwen';
    if (/deepseek/.test(lower)) return 'deepseek';
    if (/glm/.test(lower)) return 'glm';
    if (/kimi/.test(lower)) return 'kimi';
    if (/grok/.test(lower)) return 'grok';
    if (/minimax/.test(lower)) return 'minimax';
    if (/llama/.test(lower)) return 'llama';
    if (/mistral|mixtral/.test(lower)) return 'mistral';
    if (/gemma/.test(lower)) return 'gemma';
    if (/phi-/.test(lower)) return 'phi';
    return 'unknown';
  })();
  let kind: model_kind = 'text';
  if (/video|seedance|(^|[/_.-])sora([/_.-]|$)|(^|[/_.-])veo([/_.-]|$)|kling|hailuo|runway/.test(lower)) kind = 'video';
  else if (/embed|bge-|rerank|(^|[/_.-])e5-/.test(lower)) kind = 'embedding';
  else if (/moderation|(^|[/_.-])guard([/_.-]|$)|safety/.test(lower)) kind = 'moderation';
  else if (/cosyvoice|speech-|whisper|asr|(^|[/_.-])tts([/_.-]|$)|realtime|audio/.test(lower)) kind = 'audio';
  else if (/image|dall-?e|flux|stable-diffusion|sdxl|imagen|seedream|recraft|ideogram|midjourney|kolors|wanx|cogview|playground-v/.test(lower)) kind = 'image';
  else if (family === 'unknown' && !/chat|instruct|reason|general|text/.test(lower)) kind = 'unknown';
  return {
    kind, family, tier: kind === 'unknown' ? 'unknown' : tier,
    features: {
      code,
      vision: token('vl') || token('vision') || /gpt-4o|gemini-\d/.test(lower),
      reasoning: ['r1', 'reason', 'reasoning', 'thinking'].some(token) || /(^|[/_.-])o[134]([/_.-]|$)/.test(lower),
      fast: lean || token('flash') || token('mini')
    }
  };
};

const family_base: Record<model_family, number> = {
  claude: 31, gpt: 30, gemini: 29, qwen: 28, glm: 27, kimi: 27, deepseek: 26, grok: 25, minimax: 24,
  llama: 21, mistral: 21, gemma: 19, phi: 18, unknown: 20
};
const text_tier_bonus: Record<model_tier, number> = { flagship: 10, strong: 7, mid: 4, lean: 0, unknown: 2 };
const image_tier_bonus: Record<model_tier, number> = { flagship: 12, strong: 8, mid: 4, lean: 0, unknown: 1 };

export type route_candidate = {
  provider: string;
  providerLabel: string;
  logo: string;
  accent: string;
  model: string;
  score: number;
  reason: string;
  coolingDown: boolean;
  recentFailures: number;
  preferred: boolean;
  recommended: boolean;
  meta: model_class;
};

export type route_choice_group = {
  provider: string;
  label: string;
  logo: string;
  accent: string;
  models: route_candidate[];
};

export type task_view = {
  id: task_id;
  label: string;
  description: string;
  kind: 'text' | 'image';
  preference: task_preference | null;
  preferred: route_candidate | null;
  recommended: route_candidate | null;
  choices: route_choice_group[];
};

const task_labels: Record<task_id, string> = { notes: 'SmartNotes', images: 'Images', study: 'Study tools' };
const task_descriptions: Record<task_id, string> = {
  notes: 'Rich SmartNotes guide generation, research, and cover illustrations.',
  images: 'Cover art and other generated images for study materials.',
  study: 'Reports, video scripts, quizzes, exams, flashcards, planners, mind maps, debates, companion, and podcast scripts.'
};
const task_kind = (task: task_id): 'text' | 'image' => task === 'images' ? 'image' : 'text';

const model_entry_cache = new Map<string, { at: number; fingerprint: string; models: model_entry_like[] }>();
const CACHE_TTL = 10 * 60 * 1000;
type model_entry_like = { id: string; source?: string };

const provider_fingerprint = (provider: string, settings: { protocol?: string; address?: string; name?: string; key?: string }) => createHash('sha256')
  .update(JSON.stringify({
    provider, protocol: settings.protocol || '', address: settings.address || '', name: settings.name || '',
    key: settings.key ? createHash('sha256').update(settings.key).digest('hex') : ''
  })).digest('hex').slice(0, 20);

const fallback_models = (provider: string, settings: { name?: string }, env: env): model_entry_like[] => {
  const found: model_entry_like[] = [], seen = new Set<string>();
  const add = (id: unknown, source: string) => {
    if (typeof id !== 'string' || !id.trim() || seen.has(id.trim())) return;
    seen.add(id.trim());
    found.push({ id: id.trim(), source });
  };
  if (settings.name) add(settings.name, 'configured');
  for (const model of runtime_state().manual[provider] || []) add(model, 'manual');
  for (const name of provider_manual_env_names(provider)) for (const model of env_list(env[name])) add(model, 'manual');
  return found;
};

const discover_provider_models = async (provider: string, settings: { protocol?: string; address?: string; name?: string; key?: string }, env: env, options: { refresh?: boolean; signal?: AbortSignal }): Promise<model_entry_like[]> => {
  const fingerprint = provider_fingerprint(provider, settings), cached = model_entry_cache.get(provider), now = Date.now();
  if (!options.refresh && cached && cached.fingerprint === fingerprint && now - cached.at < CACHE_TTL) return cached.models;
  const timeout = AbortSignal.timeout(4500);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const result = await list_models(provider, env, signal);
    if (options.signal?.aborted) throw options.signal.reason ?? new Error('aborted');
    const models = result.models.length ? result.models.map(model => ({ id: model.id, source: model.source })) : fallback_models(provider, settings, env);
    model_entry_cache.set(provider, { at: Date.now(), fingerprint, models });
    return models;
  } catch (err) {
    if (options.signal?.aborted) throw options.signal.reason ?? err;
    if (cached && cached.fingerprint === fingerprint) return cached.models;
    return fallback_models(provider, settings, env);
  }
};

const outcome_for = (state: ReturnType<typeof read_task_state>, task: task_id, provider: string, model: string): task_outcome | undefined => state.stats[task]?.[provider]?.[model];

const score_and_reason = (task: task_id, provider: string, model: string, meta: model_class, outcome: task_outcome | undefined, now: number) => {
  let score = task === 'images' ? 55 + image_tier_bonus[meta.tier] : family_base[meta.family] + text_tier_bonus[meta.tier];
  if (task === 'notes' && meta.family === 'deepseek') score -= 25;
  if (task !== 'images' && meta.features.code) score -= 12;
  if (task === 'study' && meta.tier === 'lean') score += 2;
  const recentSuccess = outcome?.lastSuccessAt && now - outcome.lastSuccessAt <= 7 * 86400000 ? Math.min(outcome.successes, 5) * 0.5 : 0;
  const recentFailures = outcome ? outcome.failureTimes.filter(at => at > 0 && now - at <= 7 * 86400000).length : 0;
  score += recentSuccess - Math.min(recentFailures, 5) * (task === 'images' ? 4 : 3);
  const coolingDown = !!outcome && outcome.consecutiveFailures >= 2 && outcome.lastFailureAt > 0 && now - outcome.lastFailureAt <= 30 * 60 * 1000;
  const reason = (() => {
    if (coolingDown) return `Cooling down after ${outcome!.consecutiveFailures} recent failures on ${task_labels[task]}`;
    if (task === 'notes' && meta.family === 'deepseek') return 'Lower priority on SmartNotes after unreliable structured output';
    if (task === 'images') {
      if (meta.tier === 'flagship') return 'High-quality image generation fit';
      if (meta.tier === 'lean') return 'Faster image model; useful fallback';
      return 'Available image generation model';
    }
    if (meta.tier === 'flagship' || meta.tier === 'strong') {
      return task === 'notes' ? 'Strong instruction-following for structured notes' : 'Strong fit for structured study tools';
    }
    if (meta.tier === 'lean') return task === 'notes' ? 'Lightweight model; lower priority for rich notes' : 'Lightweight study model; useful fallback';
    if (meta.kind === 'unknown') return 'Unknown model family; kept as a low-priority fallback';
    return task === 'notes' ? 'General model suitable for study notes' : 'General model suitable for study tools';
  })();
  return { score: Math.round(score * 10) / 10, reason, coolingDown, recentFailures };
};

export type rank_options = { refresh?: boolean; now?: number; signal?: AbortSignal };

export const rank_candidates = async (task: task_id, env: env = process.env, options: rank_options = {}): Promise<route_candidate[]> => {
  if (!task_ids.includes(task)) throw new Error('unsupported task');
  const now = options.now ?? Date.now();
  const summaries = provider_summaries(env).providers.filter(provider => provider.configured);
  const provider_order = new Map(summaries.map((provider, index) => [provider.id, index]));
  const state = read_task_state(env);
  if (options.signal?.aborted) throw options.signal.reason ?? new Error('aborted');
  const per_provider = await Promise.all(summaries.map(async provider => {
    let settings: { protocol?: string; address?: string; name?: string; key?: string };
    try { settings = provider_settings(provider.id, env).settings; } catch { return { provider, models: [] as model_entry_like[], adapter: null as 'openai' | 'gemini' | null }; }
    const adapter = task === 'images' ? image_adapter(provider.id, env) : null;
    if (task === 'images' && !adapter) return { provider, models: [] as model_entry_like[], adapter };
    let models: model_entry_like[];
    try { models = await discover_provider_models(provider.id, settings, env, options); }
    catch (err) { if (options.signal?.aborted) throw options.signal.reason ?? err; models = fallback_models(provider.id, settings, env); }
    if (task === 'images' && provider.id === 'leaflow') {
      const default_image = env.LEAFLOW_IMAGE_MODEL || 'qwen-image-2.1-turbo';
      if (!models.some(model => model.id === default_image)) models = [...models, { id: default_image, source: 'configured' }];
    }
    return { provider, models, adapter };
  }));
  type pool_item = { provider: typeof summaries[number]; entry: model_entry_like; meta: model_class };
  const text_pool: pool_item[] = [], image_pool: pool_item[] = [], seen = new Set<string>();
  for (const group of per_provider) {
    for (const entry of group.models) {
      if (!entry.id || seen.has(`${group.provider.id}\0${entry.id}`)) continue;
      const meta = classify_model(entry.id);
      if (task === 'images') {
        if (meta.kind !== 'image') continue;
        seen.add(`${group.provider.id}\0${entry.id}`);
        image_pool.push({ provider: group.provider, entry, meta });
      } else if (meta.kind === 'text' || meta.kind === 'unknown') {
        seen.add(`${group.provider.id}\0${entry.id}`);
        text_pool.push({ provider: group.provider, entry, meta });
      }
    }
  }
  let pool = image_pool;
  if (task !== 'images') {
    const non_code = text_pool.filter(item => !item.meta.features.code);
    pool = non_code.length ? non_code : text_pool;
  }
  const candidates: route_candidate[] = pool.map(({ provider, entry, meta }) => {
    const scored = score_and_reason(task, provider.id, entry.id, meta, outcome_for(state, task, provider.id, entry.id), now);
    return {
      provider: provider.id, providerLabel: provider.label, logo: provider.logo, accent: provider.accent,
      model: entry.id, score: scored.score, reason: scored.reason, coolingDown: scored.coolingDown,
      recentFailures: scored.recentFailures, preferred: false, recommended: false, meta
    };
  });
  const automatic = [...candidates].sort((a, b) => {
    if (a.coolingDown !== b.coolingDown) return a.coolingDown ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    const order = (provider_order.get(a.provider) ?? 999) - (provider_order.get(b.provider) ?? 999);
    return order !== 0 ? order : a.model.localeCompare(b.model);
  });
  const recommended = automatic[0] || null;
  if (recommended) recommended.recommended = true;
  const preference = state.preferences[task] || null;
  let preferred: route_candidate | null = null;
  if (preference) {
    const normalized = preference.provider === 'api_route' || preference.provider === 'api-route' ? 'apiroute' : preference.provider === 'rapid-mlx' ? 'rapidmlx' : preference.provider;
    preferred = candidates.find(candidate => candidate.provider === normalized && candidate.model === preference.model) || null;
    if (preferred) preferred.preferred = true;
  }
  if (!preferred) return automatic;
  return [preferred, ...automatic.filter(candidate => candidate !== preferred)];
};

export const resolve_task_models = async (task: task_id, env: env = process.env, options: rank_options = {}): Promise<task_view> => {
  const ordered = await rank_candidates(task, env, options);
  const preferred = ordered.find(candidate => candidate.preferred) || null;
  const recommended = ordered.find(candidate => candidate.recommended) || null;
  const groups = new Map<string, route_choice_group>();
  for (const candidate of ordered) {
    let group = groups.get(candidate.provider);
    if (!group) {
      group = { provider: candidate.provider, label: candidate.providerLabel, logo: candidate.logo, accent: candidate.accent, models: [] };
      groups.set(candidate.provider, group);
    }
    group.models.push(candidate);
  }
  return {
    id: task,
    label: task_labels[task],
    description: task_descriptions[task],
    kind: task_kind(task),
    preference: preferred ? { provider: preferred.provider, model: preferred.model } : null,
    preferred,
    recommended,
    choices: [...groups.values()]
  };
};

export const tasks_overview = async (env: env = process.env, options: rank_options = {}) => {
  const tasks: task_view[] = [];
  for (const task of task_ids) tasks.push(await resolve_task_models(task, env, options));
  return { tasks, web: web_research_enabled(env) };
};

export type routing_attempt = { provider: string; model: string; reason: string };

export class TaskRoutingError extends Error {
  task: task_id;
  attempts: routing_attempt[];
  constructor(task: task_id, attempts: routing_attempt[]) {
    const label = task_labels[task];
    const detail = attempts.length ? ` Tried ${attempts.map(item => `${item.provider}/${item.model} (${item.reason})`).join('; ')}.` : '';
    super(`No connected ${task === 'images' ? 'image' : 'text'} model completed ${label}.${detail}`);
    this.name = 'TaskRoutingError';
    this.task = task;
    this.attempts = attempts;
  }
}

const safe_reason = (err: unknown): string => {
  if (err instanceof Error) {
    const message = err.message.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (message && message.length <= 140 && !/bearer|api[_ -]?key|sk-[a-z0-9]/i.test(message)) return message;
  }
  return 'request failed';
};

const abort_error = (signal: AbortSignal) => signal.reason instanceof Error ? signal.reason : new Error('aborted');

export type run_text_options<T> = {
  env?: env;
  signal?: AbortSignal;
  maxAttempts?: number;
  now?: number;
  refresh?: boolean;
  validate?: (value: T) => boolean;
  execute: (candidate: { provider: string; model: string; route: route_candidate }, prompt: string) => Promise<T>;
  on_attempt?: (candidate: route_candidate) => void;
};

export type routed_text_result<T> = {
  value: T;
  provider: string;
  providerLabel: string;
  model: string;
  preferred: boolean;
  fallbackFrom?: routing_attempt[];
};

export const run_text_task = async <T>(task: Exclude<task_id, 'images'>, promptContext: string, options: run_text_options<T>): Promise<routed_text_result<T>> => {
  const env = options.env || process.env, now = options.now ?? Date.now();
  const ranked = await rank_candidates(task, env, { now, signal: options.signal, refresh: options.refresh });
  const attempts: routing_attempt[] = [], limit = Math.max(1, Math.min(options.maxAttempts ?? 4, 4));
  for (const candidate of ranked) {
    if (options.signal?.aborted) throw abort_error(options.signal);
    if (attempts.length >= limit) break;
    if (attempts.some(item => item.provider === candidate.provider && item.model === candidate.model)) continue;
    options.on_attempt?.(candidate);
    try {
      const value = await options.execute({ provider: candidate.provider, model: candidate.model, route: candidate }, promptContext);
      if (options.signal?.aborted) throw abort_error(options.signal);
      if (options.validate && !options.validate(value)) throw new Error('validation failed');
      record_task_outcome(task, candidate.provider, candidate.model, true, env, now);
      return {
        value, provider: candidate.provider, providerLabel: candidate.providerLabel, model: candidate.model, preferred: candidate.preferred,
        ...(attempts.length ? { fallbackFrom: attempts } : {})
      };
    } catch (err) {
      if (options.signal?.aborted) throw abort_error(options.signal);
      const reason = safe_reason(err);
      attempts.push({ provider: candidate.provider, model: candidate.model, reason });
      record_task_outcome(task, candidate.provider, candidate.model, false, env, now);
    }
  }
  throw new TaskRoutingError(task, attempts);
};

export type run_image_options = {
  env?: env;
  signal?: AbortSignal;
  maxAttempts?: number;
  now?: number;
  refresh?: boolean;
  on_attempt?: (candidate: route_candidate) => void;
};

export type routed_image_result = {
  image: generated_image;
  provider: string;
  providerLabel: string;
  model: string;
  preferred: boolean;
  fallbackFrom?: routing_attempt[];
};

export const run_image_task = async (prompt: string, options: run_image_options = {}): Promise<routed_image_result> => {
  const env = options.env || process.env, now = options.now ?? Date.now();
  const ranked = await rank_candidates('images', env, { now, signal: options.signal, refresh: options.refresh });
  const attempts: routing_attempt[] = [], limit = Math.max(1, Math.min(options.maxAttempts ?? 3, 3));
  for (const candidate of ranked) {
    if (options.signal?.aborted) throw abort_error(options.signal);
    if (attempts.length >= limit) break;
    if (attempts.some(item => item.provider === candidate.provider && item.model === candidate.model)) continue;
    options.on_attempt?.(candidate);
    try {
      const image = await generate_image_with(candidate.provider, candidate.model, prompt, env, options.signal);
      if (!image || !image.data.length) throw new Error('invalid image response');
      record_task_outcome('images', candidate.provider, candidate.model, true, env, now);
      return {
        image, provider: candidate.provider, providerLabel: candidate.providerLabel, model: candidate.model, preferred: candidate.preferred,
        ...(attempts.length ? { fallbackFrom: attempts } : {})
      };
    } catch (err) {
      if (options.signal?.aborted) throw abort_error(options.signal);
      const reason = safe_reason(err);
      attempts.push({ provider: candidate.provider, model: candidate.model, reason });
      record_task_outcome('images', candidate.provider, candidate.model, false, env, now);
    }
  }
  throw new TaskRoutingError('images', attempts);
};

export const task_label = (task: task_id) => task_labels[task];

export const explain_task_error = (err: unknown) => err instanceof TaskRoutingError ? err.message : null;

export const generate_text_for_task = (candidate: { provider: string; model: string }, prompt: string, topic: string, env: env, schema: Record<string, unknown> | undefined, signal: AbortSignal | undefined, history: { role: string; content: string }[] = []) =>
  generate_with(candidate.provider, candidate.model, prompt, topic, env, history, schema, signal);
