type env = Record<string, string | undefined>;

export const model = async (prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = []) => {
  const provider = env.LLM_PROVIDER || 'ollama';
  const local = provider === 'ollama';
  let address: string, key: string | undefined, name: string;
  switch (provider) {
    case 'ollama': address = env.OLLAMA_BASE_URL || 'http://localhost:11434'; name = env.OLLAMA_MODEL || 'llama4'; break;
    case 'openai': address = 'https://api.openai.com/v1'; key = env.OPENAI_API_KEY; name = env.OPENAI_MODEL || 'gpt-4o-mini'; break;
    case 'gemini': address = 'https://generativelanguage.googleapis.com/v1beta/openai'; key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.gemini; name = env.GEMINI_MODEL || env.gemini_model || 'gemini-2.5-flash'; break;
    case 'claude': address = 'https://api.anthropic.com/v1'; key = env.ANTHROPIC_API_KEY; name = env.CLAUDE_MODEL || 'claude-3-5-sonnet-latest'; break;
    case 'openrouter': address = 'https://openrouter.ai/api/v1'; key = env.OPENROUTER_API_KEY; name = env.openrouter_model || 'google/gemini-2.5-flash'; break;
    case 'requesty': address = env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1'; key = env.REQUESTY_API_KEY; name = env.REQUESTY_MODEL || 'openai/gpt-4o-mini'; break;
    case 'cheaperinference': address = env.CHEAPER_INFERENCE_BASE_URL || 'https://api.cheaperinference.com/v1'; key = env.CHEAPER_INFERENCE_API_KEY; name = env.CHEAPER_INFERENCE_MODEL || 'gpt-5.4-mini'; break;
    case 'grok': address = env.GROK_BASE || 'https://api.x.ai/v1'; key = env.XAI_API_KEY; name = env.GROK_MODEL || 'grok-2-latest'; break;
    case 'minimax': address = 'https://api.minimax.io/v1'; key = env.MINIMAX_API_KEY; name = env.MINIMAX_MODEL || 'MiniMax-M3'; break;
    case 'apiroute': case 'api_route': case 'api-route':
      address = env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1'; key = env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY; name = env.API_ROUTE_MODEL || env.APIROUTE_MODEL || 'gpt-5.4-mini'; break;
    default: throw new Error('unsupported model provider');
  }
  const base = new URL(address);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !(local && base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)))) throw new Error('invalid model url');
  if (!local && !key) throw new Error('model credentials missing');
  const url = new URL(base);
  url.pathname = local ? '/api/chat' : `${base.pathname.replace(/\/+$/, '')}/${provider === 'claude' ? 'messages' : 'chat/completions'}`;
  const messages = [{ role: 'system', content: prompt }, ...history, { role: 'user', content: topic }];
  const body = provider === 'claude'
    ? { model: name, system: prompt, messages: messages.slice(1), max_tokens: 16384 }
    : { model: name, messages, stream: false };
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { 'content-type': 'application/json', ...(provider === 'claude' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : !local ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body)
  });
  if (!response.ok || !response.body) throw new Error('model request failed');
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
  const content = local ? data?.message?.content : provider === 'claude'
    ? Array.isArray(data?.content) ? data.content.filter((part: { type: string; text?: string }) => part.type === 'text' && typeof part.text === 'string').map((part: { text: string }) => part.text).join('') : undefined
    : data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length > 128000) throw new Error('invalid model response');
  return content;
};
