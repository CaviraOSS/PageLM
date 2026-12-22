import { settings as gemini } from '../gemini/index.ts';
import { read_json } from '../http.ts';
import { catalog } from '../litellm/index.ts';

type env = Record<string, string | undefined>;
type settings = { protocol: 'ollama' | 'claude' | 'openai'; address: string; name: string; key?: string; routing?: boolean; proxy?: boolean };

const providers: Record<string, (env: env) => settings> = {
  ollama: env => ({ protocol: 'ollama', address: env.OLLAMA_BASE_URL || 'http://localhost:11434', name: env.OLLAMA_MODEL || 'llama4' }),
  openai: env => ({ protocol: 'openai', address: 'https://api.openai.com/v1', key: env.OPENAI_API_KEY, name: env.OPENAI_MODEL || 'gpt-4o-mini' }),
  gemini,
  litellm: env => ({ protocol: 'openai', address: `${(env.LITELLM_BASE_URL || 'http://localhost:4000').trim().replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`, key: env.LITELLM_API_KEY, name: env.LITELLM_MODEL || '', proxy: true }),
  rapidmlx: env => ({ protocol: 'openai', address: env.RAPID_MLX_BASE_URL || 'http://localhost:8000/v1', key: env.RAPID_MLX_API_KEY, name: env.RAPID_MLX_MODEL || 'default', proxy: true }),
  claude: env => ({ protocol: 'claude', address: 'https://api.anthropic.com/v1', key: env.ANTHROPIC_API_KEY, name: env.CLAUDE_MODEL || 'claude-sonnet-5-5' }),
  openrouter: env => ({ protocol: 'openai', address: 'https://openrouter.ai/api/v1', key: env.OPENROUTER_API_KEY, name: env.OPENROUTER_MODEL || env.openrouter_model || 'google/gemini-3.5-flash-lite', routing: true }),
  requesty: env => ({ protocol: 'openai', address: env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1', key: env.REQUESTY_API_KEY, name: env.REQUESTY_MODEL || 'openai/gpt-4o-mini' }),
  cheaperinference: env => ({ protocol: 'openai', address: env.CHEAPER_INFERENCE_BASE_URL || 'https://api.cheaperinference.com/v1', key: env.CHEAPER_INFERENCE_API_KEY, name: env.CHEAPER_INFERENCE_MODEL || 'gpt-5.4-mini' }),
  grok: env => ({ protocol: 'openai', address: env.GROK_BASE || 'https://api.grok.com/v1', key: env.XAI_API_KEY, name: env.GROK_MODEL || 'grok-4.7' }),
  minimax: env => ({ protocol: 'openai', address: 'https://api.minimax.io/v1', key: env.MINIMAX_API_KEY, name: env.MINIMAX_MODEL || 'MiniMax-M3' }),
  apiroute: env => ({ protocol: 'openai', address: env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1', key: env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY, name: env.API_ROUTE_MODEL || env.APIROUTE_MODEL || 'gpt-5.4-mini' })
};

const compatible: Record<string, [string, string, string]> = {
  atlara: ['ATLARA', 'https://api.atlara.ai/v1', 'DeepSeek-V4.1-Flash'],
  atlascloud: ['ATLASCLOUD', 'https://api.atlascloud.ai/v1', 'deepseek-ai/deepseek-v4-flash'],
  bf16: ['BF16', 'https://api.bf16.ai/v1', 'deepseek/deepseek-v4.1-flash-uncensored-fast'],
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

export const generate = async (prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal) => {
  const timeout = AbortSignal.timeout(60000), signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  const requested = env.LLM_PROVIDER || 'ollama';
  const provider = requested === 'api_route' || requested === 'api-route' ? 'apiroute' : requested === 'rapid-mlx' ? 'rapidmlx' : requested;
  if (!Object.hasOwn(providers, provider)) throw new Error('unsupported model provider');
  const raw_limit = env.LLM_MAX_OUTPUT_TOKENS || '16384';
  let limit = Number(raw_limit);
  if (!/^[1-9]\d*$/.test(raw_limit) || !Number.isSafeInteger(limit)) throw new Error('invalid LLM_MAX_OUTPUT_TOKENS');
  const settings = providers[provider](env), { protocol, address, key, routing, proxy } = settings, local = protocol === 'ollama';
  let { name } = settings;
  const base = new URL(address);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((local || proxy) && base.protocol === 'http:' && loopback))) throw new Error('invalid model url');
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
  const messages = [{ role: 'system', content: prompt }, ...history, { role: 'user', content: topic }];
  const body = protocol === 'claude'
    ? { model: name, system: prompt, messages: messages.slice(1), max_tokens: limit, ...(schema && { output_config: { format: { type: 'json_schema', schema } } }) }
    : { model: name, messages, stream: false, ...(local ? { options: { num_predict: limit } } : provider === 'apiroute' || proxy || Object.hasOwn(compatible, provider) ? { max_tokens: limit } : { max_completion_tokens: limit }), ...(routing && { provider: { require_parameters: true } }), ...(schema && (local ? { format: schema } : { response_format: { type: 'json_schema', json_schema: { name: 'lesson', strict: true, schema } } })) };
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', ...(protocol === 'claude' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : !local && (key || proxy) ? { authorization: `Bearer ${key || 'no-key'}` } : {}) },
    body: JSON.stringify(body)
  });
  const data = await read_json(response) as { done_reason?: string; stop_reason?: string; choices?: { finish_reason?: string; message?: { refusal?: unknown; content?: unknown } }[]; message?: { content?: unknown }; content?: { type?: string; text?: string }[] };
  if (data?.done_reason === 'length' || data?.stop_reason === 'max_tokens' || data?.choices?.[0]?.finish_reason === 'length' || (schema && (data?.stop_reason === 'refusal' || data?.choices?.[0]?.finish_reason === 'content_filter' || data?.choices?.[0]?.message?.refusal))) throw new Error('incomplete model response');
  let content = local ? data?.message?.content : protocol === 'claude'
    ? Array.isArray(data?.content) ? data.content.filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('') : undefined
    : data?.choices?.[0]?.message?.content;
  if (Array.isArray(content) && provider === 'litellm') content = content.map((part: unknown) => typeof part === 'string' ? part : part && typeof part === 'object' && 'type' in part && part.type === 'text' && 'text' in part && typeof part.text === 'string' ? part.text : '').join('');
  if (typeof content !== 'string' || content.length > 128000) throw new Error('invalid model response');
  return content;
};
