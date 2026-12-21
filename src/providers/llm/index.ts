import { settings as gemini } from '../gemini/index.ts';

type env = Record<string, string | undefined>;
type settings = { protocol: 'ollama' | 'claude' | 'openai'; address: string; name: string; key?: string; routing?: boolean };

const providers: Record<string, (env: env) => settings> = {
  ollama: env => ({ protocol: 'ollama', address: env.OLLAMA_BASE_URL || 'http://localhost:11434', name: env.OLLAMA_MODEL || 'llama4' }),
  openai: env => ({ protocol: 'openai', address: 'https://api.openai.com/v1', key: env.OPENAI_API_KEY, name: env.OPENAI_MODEL || 'gpt-4o-mini' }),
  gemini,
  claude: env => ({ protocol: 'claude', address: 'https://api.anthropic.com/v1', key: env.ANTHROPIC_API_KEY, name: env.CLAUDE_MODEL || 'claude-sonnet-5-5' }),
  openrouter: env => ({ protocol: 'openai', address: 'https://openrouter.ai/api/v1', key: env.OPENROUTER_API_KEY, name: env.OPENROUTER_MODEL || env.openrouter_model || 'google/gemini-3.5-flash-lite', routing: true }),
  requesty: env => ({ protocol: 'openai', address: env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1', key: env.REQUESTY_API_KEY, name: env.REQUESTY_MODEL || 'openai/gpt-4o-mini' }),
  cheaperinference: env => ({ protocol: 'openai', address: env.CHEAPER_INFERENCE_BASE_URL || 'https://api.cheaperinference.com/v1', key: env.CHEAPER_INFERENCE_API_KEY, name: env.CHEAPER_INFERENCE_MODEL || 'gpt-5.4-mini' }),
  grok: env => ({ protocol: 'openai', address: env.GROK_BASE || 'https://api.grok.com/v1', key: env.XAI_API_KEY, name: env.GROK_MODEL || 'grok-4.7' }),
  minimax: env => ({ protocol: 'openai', address: 'https://api.minimax.io/v1', key: env.MINIMAX_API_KEY, name: env.MINIMAX_MODEL || 'MiniMax-M3' }),
  apiroute: env => ({ protocol: 'openai', address: env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1', key: env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY, name: env.API_ROUTE_MODEL || env.APIROUTE_MODEL || 'gpt-5.4-mini' })
};

export const generate = async (prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal) => {
  const timeout = AbortSignal.timeout(60000), signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  const requested = env.LLM_PROVIDER || 'ollama';
  const provider = requested === 'api_route' || requested === 'api-route' ? 'apiroute' : requested;
  if (!Object.hasOwn(providers, provider)) throw new Error('unsupported model provider');
  const raw_limit = env.LLM_MAX_OUTPUT_TOKENS || '16384', limit = Number(raw_limit);
  if (!/^[1-9]\d*$/.test(raw_limit) || !Number.isSafeInteger(limit)) throw new Error('invalid LLM_MAX_OUTPUT_TOKENS');
  const { protocol, address, key, name, routing } = providers[provider](env), local = protocol === 'ollama';
  const base = new URL(address);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !(local && base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)))) throw new Error('invalid model url');
  if (!local && !key) throw new Error('model credentials missing');
  const url = new URL(base);
  url.pathname = local ? '/api/chat' : `${base.pathname.replace(/\/+$/, '')}/${protocol === 'claude' ? 'messages' : 'chat/completions'}`;
  const messages = [{ role: 'system', content: prompt }, ...history, { role: 'user', content: topic }];
  const body = protocol === 'claude'
    ? { model: name, system: prompt, messages: messages.slice(1), max_tokens: limit, ...(schema && { output_config: { format: { type: 'json_schema', schema } } }) }
    : { model: name, messages, stream: false, ...(local ? { options: { num_predict: limit } } : provider === 'apiroute' ? { max_tokens: limit } : { max_completion_tokens: limit }), ...(routing && { provider: { require_parameters: true } }), ...(schema && (local ? { format: schema } : { response_format: { type: 'json_schema', json_schema: { name: 'lesson', strict: true, schema } } })) };
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', ...(protocol === 'claude' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : !local ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body)
  });
  if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('model request failed'); }
  if (!response.body) throw new Error('model request failed');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 256000) throw new Error('model response too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (data?.done_reason === 'length' || data?.stop_reason === 'max_tokens' || data?.choices?.[0]?.finish_reason === 'length' || (schema && (data?.stop_reason === 'refusal' || data?.choices?.[0]?.finish_reason === 'content_filter' || data?.choices?.[0]?.message?.refusal))) throw new Error('incomplete model response');
  const content = local ? data?.message?.content : protocol === 'claude'
    ? Array.isArray(data?.content) ? data.content.filter((part: { type: string; text?: string }) => part.type === 'text' && typeof part.text === 'string').map((part: { text: string }) => part.text).join('') : undefined
    : data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length > 128000) throw new Error('invalid model response');
  return content;
};
