import { settings as gemini } from '../gemini/index.ts';
import { ProviderError, model_request_error, read_model_response, retryable_model_status, type usage_metrics } from './response.ts';
import { custom_instruction_block } from './instructions.ts';
import { record_usage } from './usage.ts';
import { catalog } from '../litellm/index.ts';
import { ModelError, manual_env_names, runtime_state, type env } from './state.ts';

type settings = { protocol: 'ollama' | 'claude' | 'openai'; address: string; name: string; key?: string; routing?: boolean; proxy?: boolean };

const providers: Record<string, (env: env) => settings> = {
  ollama: env => ({ protocol: 'ollama', address: env.OLLAMA_BASE_URL || 'http://localhost:11434', key: env.OLLAMA_API_KEY, name: env.OLLAMA_MODEL || 'llama4' }),
  openai: env => ({ protocol: 'openai', address: env.OPENAI_BASE_URL || 'https://api.openai.com/v1', key: env.OPENAI_API_KEY, name: env.OPENAI_MODEL || 'gpt-4o-mini' }),
  gemini,
  litellm: env => ({ protocol: 'openai', address: `${(env.LITELLM_BASE_URL || 'http://localhost:4000').trim().replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`, key: env.LITELLM_API_KEY, name: env.LITELLM_MODEL || '', proxy: true }),
  rapidmlx: env => ({ protocol: 'openai', address: env.RAPID_MLX_BASE_URL || 'http://localhost:8000/v1', key: env.RAPID_MLX_API_KEY, name: env.RAPID_MLX_MODEL || 'default', proxy: true }),
  claude: env => ({ protocol: 'claude', address: 'https://api.anthropic.com/v1', key: env.ANTHROPIC_API_KEY, name: env.CLAUDE_MODEL || 'claude-sonnet-5-5' }),
  openrouter: env => ({ protocol: 'openai', address: 'https://openrouter.ai/api/v1', key: env.OPENROUTER_API_KEY, name: env.OPENROUTER_MODEL || env.openrouter_model || 'google/gemini-3.5-flash-lite', routing: true }),
  requesty: env => ({ protocol: 'openai', address: env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1', key: env.REQUESTY_API_KEY, name: env.REQUESTY_MODEL || 'openai/gpt-4o-mini' }),
  cheaperinference: env => ({ protocol: 'openai', address: env.CHEAPER_INFERENCE_BASE_URL || 'https://api.cheaperinference.com/v1', key: env.CHEAPER_INFERENCE_API_KEY, name: env.CHEAPER_INFERENCE_MODEL || 'gpt-5.4-mini' }),
  grok: env => ({ protocol: 'openai', address: env.GROK_BASE || 'https://api.grok.com/v1', key: env.XAI_API_KEY || env.GROK_API_KEY, name: env.GROK_MODEL || 'grok-4.7' }),
  minimax: env => ({ protocol: 'openai', address: 'https://api.minimax.io/v1', key: env.MINIMAX_API_KEY, name: env.MINIMAX_MODEL || 'MiniMax-M3' }),
  apiroute: env => ({ protocol: 'openai', address: env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1', key: env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY, name: env.API_ROUTE_MODEL || env.APIROUTE_MODEL || 'gpt-5.4-mini' }),
  leaflow: env => ({ protocol: 'openai', address: env.LEAFLOW_BASE_URL || 'https://llm.leaflow.cloud/v1', key: env.LEAFLOW_API_KEY, name: env.LEAFLOW_MODEL || 'deepseek-v4.1-flash' })
};

const compatible: Record<string, [string, string, string]> = {
  atlara: ['ATLARA', 'https://api.atlara.ai/v1', 'DeepSeek-V4.1-Flash'],
  atlascloud: ['ATLASCLOUD', 'https://api.atlascloud.ai/v1', 'deepseek-ai/deepseek-v4-flash'],
  bf16: ['BF16', 'https://api.bf16.ai/v1', 'deepseek/deepseek-v4.1-flash-uncensored-fast'],
  b16a: ['B16A', 'https://b16a.cc/v1', 'deepseek-v4.1-flash'],
  infistar: ['INFISTAR', 'https://infistar.cc/v1', 'gemini-3.5-flash'],
  cloudgpu: ['CLOUDGPU', 'https://cloudgpu.app/v1', 'deepseek-v4-flash'],
  groq: ['GROQ', 'https://api.groq.com/openai/v1', 'openai/gpt-oss-120b'],
  hopscotch: ['HOPSCOTCH', 'https://api.hopscotchlabs.ai/v1', 'z-ai/glm-5.3'],
  infer: ['INFER', 'https://infer.flow7.org/v1', 'infer/claude-sonnet-5-5:low-cost'],
  llmtr: ['LLMTR', 'https://llmtr.com/v1', 'qwen/qwen3.8-flash'],
  lunomi: ['LUNOMI', 'https://api.lunomi.io/v1', 'qwen4-35b-a3b-uncensored-nothink'],
  martllm: ['MARTLLM', 'https://api.martllm.com/v1', 'deepseek/deepseek-v3.2'],
  opper: ['OPPER', 'https://api.opper.ai/v3/compat', 'claude-sonnet-4-6'],
  runcrate: ['RUNCRATE', 'https://api.runcrate.ai/v1', 'deepseek-ai/DeepSeek-V4.1-Flash'],
  worldrouter: ['WORLDROUTER', 'https://inference-api.worldrouter.ai/v1', 'claude-sonnet-4-6:value-lite']
};
for (const [id, [prefix, address, name]] of Object.entries(compatible)) providers[id] = env => ({
  protocol: 'openai', address: env[`${prefix}_BASE_URL`] || address, key: env[`${prefix}_API_KEY`], name: env[`${prefix}_MODEL`] || name
});

const model_envs: Record<string, string> = {
  ollama: 'OLLAMA_MODEL', openai: 'OPENAI_MODEL', gemini: 'GEMINI_MODEL', litellm: 'LITELLM_MODEL', rapidmlx: 'RAPID_MLX_MODEL',
  claude: 'CLAUDE_MODEL', openrouter: 'OPENROUTER_MODEL', requesty: 'REQUESTY_MODEL', cheaperinference: 'CHEAPER_INFERENCE_MODEL',
  grok: 'GROK_MODEL', minimax: 'MINIMAX_MODEL', apiroute: 'API_ROUTE_MODEL', leaflow: 'LEAFLOW_MODEL'
};
for (const [id, [prefix]] of Object.entries(compatible)) model_envs[id] = `${prefix}_MODEL`;

const labels: Record<string, string> = {
  ollama: 'Ollama', openai: 'OpenAI', gemini: 'Gemini', litellm: 'LiteLLM', rapidmlx: 'RapidMLX', claude: 'Claude',
  openrouter: 'OpenRouter', requesty: 'Requesty', cheaperinference: 'Cheaper Inference', grok: 'Grok', minimax: 'MiniMax',
  apiroute: 'API Route', leaflow: 'Leaflow'
};
for (const [id, [prefix]] of Object.entries(compatible)) {
  labels[id] = ['BF16', 'GROQ', 'LLMTR'].includes(prefix) ? prefix : prefix.charAt(0) + prefix.slice(1).toLowerCase();
}
labels.b16a = 'B16A';
labels.infistar = 'Infistar CC';

const manual_env_extras: Record<string, string[]> = {
  claude: ['ANTHROPIC_MANUAL_MODELS'],
  grok: ['XAI_MANUAL_MODELS', 'GROK_MANUAL_MODELS'],
  apiroute: ['APIROUTE_MANUAL_MODELS'],
  gemini: ['GOOGLE_MANUAL_MODELS'],
  rapidmlx: ['RAPID_MLX_MANUAL_MODELS']
};

const connection_envs: Record<string, { keys: string[]; base?: string; model: string; required: boolean }> = {
  ollama: { keys: ['OLLAMA_API_KEY'], base: 'OLLAMA_BASE_URL', model: 'OLLAMA_MODEL', required: false },
  openai: { keys: ['OPENAI_API_KEY'], base: 'OPENAI_BASE_URL', model: 'OPENAI_MODEL', required: true },
  gemini: { keys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], model: 'GEMINI_MODEL', required: true },
  litellm: { keys: ['LITELLM_API_KEY'], base: 'LITELLM_BASE_URL', model: 'LITELLM_MODEL', required: false },
  rapidmlx: { keys: ['RAPID_MLX_API_KEY'], base: 'RAPID_MLX_BASE_URL', model: 'RAPID_MLX_MODEL', required: false },
  claude: { keys: ['ANTHROPIC_API_KEY'], model: 'CLAUDE_MODEL', required: true },
  openrouter: { keys: ['OPENROUTER_API_KEY'], model: 'OPENROUTER_MODEL', required: true },
  requesty: { keys: ['REQUESTY_API_KEY'], base: 'REQUESTY_BASE_URL', model: 'REQUESTY_MODEL', required: true },
  cheaperinference: { keys: ['CHEAPER_INFERENCE_API_KEY'], base: 'CHEAPER_INFERENCE_BASE_URL', model: 'CHEAPER_INFERENCE_MODEL', required: true },
  grok: { keys: ['XAI_API_KEY', 'GROK_API_KEY'], base: 'GROK_BASE', model: 'GROK_MODEL', required: true },
  minimax: { keys: ['MINIMAX_API_KEY'], model: 'MINIMAX_MODEL', required: true },
  apiroute: { keys: ['API_ROUTE_API_KEY', 'APIROUTE_API_KEY'], base: 'API_ROUTE_BASE_URL', model: 'API_ROUTE_MODEL', required: true },
  leaflow: { keys: ['LEAFLOW_API_KEY'], base: 'LEAFLOW_BASE_URL', model: 'LEAFLOW_MODEL', required: true }
};
for (const [id, [prefix]] of Object.entries(compatible)) connection_envs[id] = {
  keys: [`${prefix}_API_KEY`], base: `${prefix}_BASE_URL`, model: `${prefix}_MODEL`, required: true
};

export const normalize_provider = (requested: string) => {
  const id = requested.trim().toLowerCase();
  if (id === 'api_route' || id === 'api-route') return 'apiroute';
  if (id === 'rapid-mlx') return 'rapidmlx';
  if (['infistar_cc', 'infistar.cc', 'infistar-cc', 'infistarcc'].includes(id)) return 'infistar';
  if (['b16a_cc', 'b16a.cc', 'b16a-cc'].includes(id)) return 'b16a';
  return id;
};

export const provider_has = (provider: string) => Object.hasOwn(providers, normalize_provider(provider));
export const provider_ids = () => Object.keys(providers);
export const provider_connection_envs = (provider: string) => connection_envs[normalize_provider(provider)];
export const provider_label = (provider: string) => labels[normalize_provider(provider)] || provider;
export const provider_custom_base = (provider: string, env: env) => {
  const base_env = connection_envs[normalize_provider(provider)]?.base;
  return !!(base_env && env[base_env]);
};
export const provider_model_envs = model_envs;
export const provider_manual_env_names = (provider: string) => manual_env_names(provider, model_envs[provider], manual_env_extras);
export const provider_settings = (provider: string, env: env = process.env): { id: string; settings: settings } => {
  const id = normalize_provider(provider);
  if (!Object.hasOwn(providers, id)) throw new ModelError('unsupported model provider');
  return { id, settings: providers[id](env) };
};

export const generate_with = async (provider_input: string, model_input: string | undefined, prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal, on_token?: (text: string) => void, on_usage?: (usage: usage_metrics) => void) => {
  const provider = normalize_provider(provider_input);
  if (!Object.hasOwn(providers, provider)) throw new Error('unsupported model provider');
  const raw_timeout = provider === 'groq' ? env.GROQ_TIMEOUT_MS || '60000' : '60000', duration = Number(raw_timeout);
  if (!/^[1-9]\d*$/.test(raw_timeout) || !Number.isSafeInteger(duration) || duration > 2147483647) throw new Error('invalid GROQ_TIMEOUT_MS');
  const timeout = AbortSignal.timeout(duration), signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  const limit_name = provider === 'groq' && env.GROQ_MAXTOK ? 'GROQ_MAXTOK' : env.LLM_MAX_OUTPUT_TOKENS ? 'LLM_MAX_OUTPUT_TOKENS' : 'LLM_MAXTOK';
  const raw_limit = env[limit_name] || '16384';
  let limit = Number(raw_limit);
  if (!/^[1-9]\d*$/.test(raw_limit) || !Number.isSafeInteger(limit)) throw new Error(`invalid ${limit_name}`);
  const settings = providers[provider](env), { protocol, address, key, routing, proxy } = settings, local = protocol === 'ollama';
  let name = model_input ?? settings.name;
  const base = new URL(address);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((local || proxy || provider_custom_base(provider, env)) && base.protocol === 'http:' && loopback))) throw new Error('invalid model url');
  if (!local && !key && !(proxy && loopback)) throw new Error('model credentials missing');
  if (provider === 'litellm') {
    let models: Awaited<ReturnType<typeof catalog>> | undefined;
    try { models = await catalog(base, key, signal); }
    catch (err) { signal.throwIfAborted(); if (!name) throw err; }
    const selected = name ? models?.find(model => model.name === name) : models?.find(model => !model.mode || model.mode === 'chat' || model.mode === 'responses');
    if (!name) name = selected?.name || '';
    if (!name) throw new Error('no chat model available');
    if (selected?.max) limit = Math.min(limit, selected.max);
  }
  const url = new URL(base);
  url.pathname = local ? '/api/chat' : `${base.pathname.replace(/\/+$/, '')}/${protocol === 'claude' ? 'messages' : 'chat/completions'}`;
  const effective_prompt = prompt + custom_instruction_block(env);
  const messages = [{ role: 'system', content: effective_prompt }, ...history, { role: 'user', content: topic }];
  const reasoning = provider === 'groq' ? env.GROQ_REASONING_EFFORT || (/^openai\/gpt-oss-(20b|120b)$/i.test(name) ? 'low' : '') : '';
  if (reasoning && !['none', 'default', 'low', 'medium', 'high', 'xhigh'].includes(reasoning)) throw new Error('invalid GROQ_REASONING_EFFORT');
  const stream_requested = typeof on_token === 'function';
  const plans: { stream: boolean; use_schema: boolean }[] = [];
  if (schema) {
    if (stream_requested) {
      plans.push({ stream: true, use_schema: true });
      plans.push({ stream: true, use_schema: false });
      plans.push({ stream: false, use_schema: true });
    } else plans.push({ stream: false, use_schema: true });
    plans.push({ stream: false, use_schema: false });
  } else {
    if (stream_requested) plans.push({ stream: true, use_schema: false });
    plans.push({ stream: false, use_schema: false });
  }
  const headers = { 'content-type': 'application/json', ...(protocol === 'claude' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : key || (!local && proxy) ? { authorization: `Bearer ${key || 'no-key'}` } : {}) };
  for (let index = 0; index < plans.length; index++) {
    const plan = plans[index];
    signal.throwIfAborted();
    const active_schema = plan.use_schema ? schema : undefined;
    const body = protocol === 'claude'
      ? { model: name, system: effective_prompt, messages: messages.slice(1), max_tokens: limit, stream: plan.stream, ...(active_schema && { output_config: { format: { type: 'json_schema', schema: active_schema } } }) }
      : { model: name, messages, stream: plan.stream, ...(plan.stream && protocol === 'openai' && !local ? { stream_options: { include_usage: true } } : {}), ...(local ? { options: { num_predict: limit } } : provider === 'apiroute' || provider === 'leaflow' || proxy || Object.hasOwn(compatible, provider) ? { max_tokens: limit } : { max_completion_tokens: limit }), ...(routing && { provider: { require_parameters: true } }), ...(reasoning && { reasoning_effort: reasoning, include_reasoning: false }), ...(active_schema && (local ? { format: active_schema } : { response_format: { type: 'json_schema', json_schema: { name: 'lesson', strict: true, schema: active_schema } } })) };
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST', redirect: 'error', signal,
        headers: { ...headers, accept: plan.stream ? protocol === 'claude' || !local ? 'text/event-stream' : 'application/x-ndjson' : 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (err) {
      if (signal.aborted) throw signal.reason ?? err;
      throw new ProviderError('model request failed', 'network');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (retryable_model_status(response.status) && index < plans.length - 1) continue;
      throw model_request_error(response.status);
    }
    let captured_usage: usage_metrics | undefined;
    const capture_usage = (usage: usage_metrics) => {
      captured_usage = { ...captured_usage, ...usage };
      on_usage?.(usage);
    };
    const content = await read_model_response(response, { provider, protocol, local, schema: active_schema, on_token, on_usage: capture_usage, stream: plan.stream });
    const estimate = (text: string) => Math.max(1, Math.ceil(text.length / 4));
    const input_text = [effective_prompt, ...history.map(item => `${item.role}: ${item.content}`), topic].join('\n');
    const input_tokens = captured_usage?.input_tokens ?? estimate(input_text);
    const output_tokens = captured_usage?.output_tokens ?? estimate(content);
    const total_tokens = captured_usage?.total_tokens ?? input_tokens + output_tokens;
    const estimated = !captured_usage || captured_usage.input_tokens === undefined || captured_usage.output_tokens === undefined;
    record_usage({ provider, model: name || 'default', input_tokens, output_tokens, total_tokens, estimated, source: 'text' }, env);
    return content;
  }
  throw new ProviderError('model request failed', 'request');
};

export const generate = async (prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal, on_token?: (text: string) => void, on_usage?: (usage: usage_metrics) => void) => {
  if (env === process.env) {
    const saved = runtime_state();
    if (saved.provider && saved.model) {
      const saved_provider = normalize_provider(saved.provider);
      if (Object.hasOwn(providers, saved_provider) && saved.model.trim() && saved.model.length <= 200) {
        return generate_with(saved_provider, saved.model, prompt, topic, env, history, schema, abort, on_token, on_usage);
      }
    }
  }
  const requested = normalize_provider(env.LLM_PROVIDER || 'ollama');
  return generate_with(requested, undefined, prompt, topic, env, history, schema, abort, on_token, on_usage);
};
