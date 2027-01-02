import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { provider_settings, provider_custom_base, provider_ids, provider_label } from '../llm/index.ts';
import { list_models, provider_summaries } from '../llm/models.ts';
import { build_runtime_env } from './credentials.ts';
import type { provider_model_metadata } from '../../providers/types.ts';

export type env = Record<string, string | undefined>;

export type capability_flag = 'vision' | 'audio' | 'structured_json' | 'tool_calling' | 'streaming' | 'reasoning' | 'local' | 'hosted';

export type model_capabilities = {
  provider: string;
  provider_label: string;
  model: string;
  kind: 'text' | 'embedding' | 'image' | 'audio' | 'video' | 'unknown';
  local: boolean;
  hosted: boolean;
  vision: boolean;
  audio: boolean;
  tts: boolean;
  stt: boolean;
  structured_json: boolean;
  tool_calling: boolean;
  reasoning: boolean;
  streaming: boolean;
  context_window: number;
  max_output_tokens: number;
  capabilities: capability_flag[];
  cost: {
    input_per_million_usd: number;
    output_per_million_usd: number;
    tier: 'free' | 'low' | 'medium' | 'high';
    estimated_per_1k_usd: number;
    custom_rate: boolean;
  };
  source: 'heuristic' | 'metadata';
  notes: string[];
};

type rate = { input_per_million: number; output_per_million: number };
type pricing_file = { default_rate?: rate; models: Array<rate & { provider: string; model: string }> };

const reference_rate = (model: string): rate | null => {
  const name = model.toLowerCase();
  if (/deepseek/.test(name)) return { input_per_million: 0.28, output_per_million: 0.42 };
  if (/gemini/.test(name)) return { input_per_million: 0.3, output_per_million: 2.5 };
  if (/claude/.test(name)) return { input_per_million: 3, output_per_million: 15 };
  if (/gpt|o1|o3|o4/.test(name)) return { input_per_million: 0.4, output_per_million: 1.6 };
  if (/qwen/.test(name)) return { input_per_million: 0.15, output_per_million: 0.6 };
  if (/grok/.test(name)) return { input_per_million: 0.3, output_per_million: 0.5 };
  if (/llama|mistral|gemma|phi|granite/.test(name)) return { input_per_million: 0.1, output_per_million: 0.2 };
  return null;
};

const read_pricing = (env: env): pricing_file => {
  const file = env.PAGELM_PRICING_PATH ? resolve(env.PAGELM_PRICING_PATH) : join(process.cwd(), 'storage', 'pricing.json');
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const result: pricing_file = { models: [] };
    if (raw.default_rate && typeof raw.default_rate === 'object') {
      const rate = raw.default_rate as Record<string, unknown>;
      if (Number.isFinite(Number(rate.input_per_million)) && Number.isFinite(Number(rate.output_per_million))) {
        result.default_rate = { input_per_million: Math.max(0, Number(rate.input_per_million)), output_per_million: Math.max(0, Number(rate.output_per_million)) };
      }
    }
    if (Array.isArray(raw.models)) {
      for (const item of raw.models) {
        if (!item || typeof item !== 'object') continue;
        const row = item as Record<string, unknown>;
        if (typeof row.provider !== 'string' || typeof row.model !== 'string') continue;
        if (!Number.isFinite(Number(row.input_per_million)) || !Number.isFinite(Number(row.output_per_million))) continue;
        result.models.push({
          provider: row.provider,
          model: row.model,
          input_per_million: Math.max(0, Number(row.input_per_million)),
          output_per_million: Math.max(0, Number(row.output_per_million))
        });
      }
    }
    return result;
  } catch {
    return { models: [] };
  }
};

const pricing_for = (provider: string, model: string, local: boolean, env: env) => {
  if (local) return { input_per_million_usd: 0, output_per_million_usd: 0, custom_rate: false };
  const pricing = read_pricing(env);
  const override = pricing.models.find(item => item.provider === provider && item.model === model);
  if (override) return { input_per_million_usd: override.input_per_million, output_per_million_usd: override.output_per_million, custom_rate: true };
  const reference = reference_rate(model);
  if (reference) return { input_per_million_usd: reference.input_per_million, output_per_million_usd: reference.output_per_million, custom_rate: false };
  const fallback = pricing.default_rate || { input_per_million: 0.5, output_per_million: 1.5 };
  return { input_per_million_usd: fallback.input_per_million, output_per_million_usd: fallback.output_per_million, custom_rate: false };
};

const is_local_provider = (provider: string, env: env): boolean => {
  if (provider === 'ollama' || provider === 'rapidmlx') return true;
  try {
    const settings = provider_settings(provider, env).settings;
    if (settings.protocol === 'ollama' || settings.proxy) return true;
    if (provider_custom_base(provider, env)) {
      const host = new URL(settings.address).hostname;
      return ['localhost', '127.0.0.1', '[::1]'].includes(host);
    }
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(settings.address).hostname);
  } catch {
    return false;
  }
};

const classify_kind = (model: string, metadata?: provider_model_metadata): model_capabilities['kind'] => {
  const output = metadata?.modalities?.output || [];
  if (output.includes('image')) return 'image';
  if (output.includes('audio')) return 'audio';
  if (output.includes('video')) return 'video';
  const name = model.toLowerCase();
  if (/embed|embedding|bge-|nomic-|mxbai|text-embedding|e5-/.test(name)) return 'embedding';
  if (/dall-e|imagen|flux|stable-diffusion|sdxl|image-gen/.test(name)) return 'image';
  if (/whisper|transcribe|speech-to-text|stt|tts|text-to-speech|audio|speech|voice|realtime|omni/.test(name)) return 'audio';
  if (/sora|veo|video/.test(name)) return 'video';
  return 'text';
};

const context_window_for = (model: string, local: boolean, fallbackMax?: number): number => {
  const name = model.toLowerCase();
  if (/gemini-(1\.5|2|3)/.test(name)) return 1_000_000;
  if (/gpt-4\.1/.test(name)) return 1_047_576;
  if (/gpt-4o|gpt-4-turbo|chatgpt-4o/.test(name)) return 128_000;
  if (/gpt-3\.5/.test(name)) return 16_385;
  if (/^o[134]|openai\/o[134]/.test(name)) return 200_000;
  if (/claude/.test(name)) return 200_000;
  if (/deepseek/.test(name)) return 128_000;
  if (/grok/.test(name)) return 131_072;
  if (/kimi|moonshot/.test(name)) return 131_072;
  if (/minimax/.test(name)) return 204_800;
  if (/qwen/.test(name)) return 131_072;
  if (/llama-?3\.[123]|llama4/.test(name)) return 131_072;
  if (/llama-?3/.test(name)) return 8_192;
  if (/mixtral/.test(name)) return 32_768;
  if (/mistral|magistral/.test(name)) return 131_072;
  if (/gemma3/.test(name)) return 131_072;
  if (/gemma/.test(name)) return 8_192;
  if (/phi-4/.test(name)) return 131_072;
  if (/command-r/.test(name)) return 131_072;
  if (fallbackMax && fallbackMax >= 4096) return fallbackMax;
  return local ? 8_192 : 32_768;
};

export const detect_model_capabilities = (
  input: { provider: string; model: string; metadata?: provider_model_metadata; max?: number },
  env: env = process.env
): model_capabilities => {
  const runtime = build_runtime_env(env);
  const provider = input.provider;
  const model = input.model;
  const name = model.toLowerCase();
  const local = is_local_provider(provider, runtime);
  const kind = classify_kind(model, input.metadata);
  const modalitiesInput = input.metadata?.modalities?.input || [];
  const vision = modalitiesInput.includes('image') || kind === 'image' || (kind !== 'embedding' && /(vision|llava|llava-|qwen[23]?-?\.?5?-?vl|pixtral|internvl|minicpm-v|molmo|gemma3|phi-4-multimodal|glm-4v|gpt-4o|gpt-4\.1|gpt-4-turbo|chatgpt-4o|claude-3|claude-4|claude-sonnet|claude-opus|claude-haiku|gemini-)/.test(name) && !/embedding|whisper|tts/.test(name));
  const audioOutput = (input.metadata?.modalities?.output || []).includes('audio');
  const stt = kind === 'audio' && /whisper|transcribe|speech-to-text|stt|voxtral/.test(name);
  const tts = (kind === 'audio' && !stt) || audioOutput || /tts|text-to-speech|speech-1|audio-preview/.test(name);
  const audioInput = modalitiesInput.includes('audio') || /audio|realtime|omni|multimodal/.test(name);
  const audio = stt || tts || audioInput;
  const textCapable = kind === 'text';
  const reasoning = typeof input.metadata?.reasoning === 'boolean' ? input.metadata.reasoning : /(^|\/|[-_])(o1|o3|o4|r1)([-_]|$)|reason|thinking|deepseek-r1|deepseek-reasoner|magistral/.test(name);
  const tool_calling = textCapable && (local
    ? /llama-?3\.[123]|qwen2\.5|qwen3|mistral|mixtral|deepseek|command-r|firefunction|hermes|granite|phi-4|gemma3/.test(name)
    : true);
  const structured_json = textCapable;
  const streaming = kind === 'text' || kind === 'audio';
  const context_window = context_window_for(model, local, input.max);
  const max_output_tokens = Math.min(context_window, Math.max(1024, Number(input.max) > 0 ? Number(input.max) : Math.min(16_384, Math.max(2048, Math.round(context_window / 4)))));
  const cost = pricing_for(provider, model, local, runtime);
  const average = (cost.input_per_million_usd + cost.output_per_million_usd) / 2;
  const tier: model_capabilities['cost']['tier'] = local || average === 0 ? 'free' : average <= 0.75 ? 'low' : average <= 4 ? 'medium' : 'high';
  const capabilities: capability_flag[] = [];
  if (vision) capabilities.push('vision');
  if (audio) capabilities.push('audio');
  if (structured_json) capabilities.push('structured_json');
  if (tool_calling) capabilities.push('tool_calling');
  if (streaming) capabilities.push('streaming');
  if (reasoning) capabilities.push('reasoning');
  capabilities.push(local ? 'local' : 'hosted');
  const notes: string[] = [];
  if (local) notes.push('Runs on a local endpoint; no cloud cost.');
  if (kind === 'embedding') notes.push('Embedding model for vectors, not chat.');
  if (stt) notes.push('Speech-to-text capable.');
  if (tts) notes.push('Text-to-speech capable.');
  if (input.metadata) notes.push('Provider metadata available.');
  return {
    provider,
    provider_label: provider_label(provider),
    model,
    kind,
    local,
    hosted: !local,
    vision: !!vision,
    audio: !!audio,
    tts: !!tts,
    stt: !!stt,
    structured_json: !!structured_json,
    tool_calling: !!tool_calling,
    reasoning: !!reasoning,
    streaming: !!streaming,
    context_window,
    max_output_tokens,
    capabilities,
    cost: {
      ...cost,
      tier,
      estimated_per_1k_usd: Math.round(((cost.input_per_million_usd * 0.7 + cost.output_per_million_usd * 0.3) / 1000) * 1_000_000) / 1_000_000
    },
    source: input.metadata ? 'metadata' : 'heuristic',
    notes
  };
};

const model_cache = new Map<string, { at: number; models: Array<{ id: string; metadata?: provider_model_metadata; max?: number }> }>();

export const capability_matrix = async (env: env = process.env, options: { refresh?: boolean } = {}) => {
  const runtime = build_runtime_env(env);
  const summary = provider_summaries(runtime);
  const configured = summary.providers.filter(provider => provider.configured);
  const models: model_capabilities[] = [];
  const providers = await Promise.all(configured.map(async provider => {
    let candidates: Array<{ id: string; metadata?: provider_model_metadata; max?: number }> = [];
    const cached = model_cache.get(provider.id);
    if (!options.refresh && cached && Date.now() - cached.at < 5 * 60 * 1000) {
      candidates = cached.models;
    } else {
      try {
        const timeout = AbortSignal.timeout(4000);
        const discovered = await list_models(provider.id, runtime, timeout);
        candidates = discovered.models.slice(0, 24).map(model => ({ id: model.id, metadata: model.metadata, max: model.max }));
      } catch {
        candidates = provider.defaultModel ? [{ id: provider.defaultModel }] : [];
      }
      if (!candidates.length && provider.defaultModel) candidates = [{ id: provider.defaultModel }];
      model_cache.set(provider.id, { at: Date.now(), models: candidates });
    }
    const caps = candidates.slice(0, 12).map(model => detect_model_capabilities({ provider: provider.id, model: model.id, metadata: model.metadata, max: model.max }, runtime));
    models.push(...caps);
    return {
      id: provider.id,
      label: provider.label,
      configured: provider.configured,
      local: caps[0]?.local ?? false,
      default_model: provider.defaultModel,
      models: caps
    };
  }));
  return {
    generated_at: Date.now(),
    total_models: models.length,
    local_models: models.filter(model => model.local).length,
    hosted_models: models.filter(model => model.hosted).length,
    vision_models: models.filter(model => model.vision).length,
    models,
    providers,
    known_providers: provider_ids().map(id => ({ id, label: provider_label(id) }))
  };
};
