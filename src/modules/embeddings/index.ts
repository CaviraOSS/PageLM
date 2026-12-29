import { createHash } from 'node:crypto';

type env = Record<string, string | undefined>;

export const embeddings = (env: env = process.env) => {
  const provider = env.EMB_PROVIDER;
  if (!provider || provider === 'none') return null;
  let protocol: 'openai' | 'gemini' | 'ollama' = 'openai', address = '', key: string | undefined, name = '';
  switch (provider) {
    case 'openai':
      address = env.OPENAI_EMBED_BASE_URL || 'https://api.openai.com/v1'; key = env.OPENAI_EMBED_API_KEY || env.OPENAI_API_KEY;
      name = env.OPENAI_EMBED_MODEL || 'text-embedding-3-large'; break;
    case 'openrouter':
      address = 'https://openrouter.ai/api/v1'; key = env.OPENROUTER_API_KEY;
      name = env.OPENAI_EMBED_MODEL || 'text-embedding-3-large'; break;
    case 'requesty':
      address = env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1'; key = env.REQUESTY_API_KEY;
      name = env.REQUESTY_EMBED_MODEL || 'openai/text-embedding-3-large'; break;
    case 'opper':
      address = env.OPPER_BASE_URL || 'https://api.opper.ai/v3/compat'; key = env.OPPER_API_KEY;
      name = env.OPPER_EMBED_MODEL || 'text-embedding-3-large'; break;
    case 'apiroute': case 'api_route': case 'api-route':
      address = env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1'; key = env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY;
      name = env.OPENAI_EMBED_MODEL || 'text-embedding-3-large'; break;
    case 'litellm':
      address = `${(env.LITELLM_BASE_URL || 'http://localhost:4000').trim().replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`;
      key = env.LITELLM_API_KEY; name = env.LITELLM_EMBED_MODEL || ''; break;
    case 'ollama':
      protocol = 'ollama'; address = env.OLLAMA_BASE_URL || 'http://localhost:11434';
      key = env.OLLAMA_API_KEY; name = env.OLLAMA_EMBED_MODEL || env.OLLAMA_MODEL || 'llama4'; break;
    case 'gemini':
      protocol = 'gemini'; address = 'https://generativelanguage.googleapis.com/v1beta';
      key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.gemini; name = env.GEMINI_EMBED_MODEL || env.gemini_embed_model || 'text-embedding-004'; break;
    case 'leaflow':
      address = env.LEAFLOW_BASE_URL || 'https://llm.leaflow.cloud/v1'; key = env.LEAFLOW_API_KEY;
      name = env.LEAFLOW_EMBED_MODEL || 'text-embedding-v4'; break;
    case 'infistar':
      address = env.INFISTAR_BASE_URL || 'https://infistar.cc/v1'; key = env.INFISTAR_API_KEY;
      name = env.INFISTAR_EMBED_MODEL || 'text-embedding-3-large'; break;
    case 'b16a':
      address = env.B16A_BASE_URL || 'https://b16a.cc/v1'; key = env.B16A_API_KEY;
      name = env.B16A_EMBED_MODEL || 'text-embedding-3-large'; break;
    default: throw new Error('unsupported embedding provider');
  }
  if (!name || (protocol === 'gemini' && !/^[a-zA-Z0-9._-]+$/.test(name))) throw new Error('invalid embedding model');
  // Same paranoid URL rules as chat: no creds/query/hash nonsense, and plain http is only
  // for loopback local proxies/custom bases we actually meant to hit.
  const base = new URL(address), loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  const custom_http = (provider === 'leaflow' && env.LEAFLOW_BASE_URL) || (provider === 'infistar' && env.INFISTAR_BASE_URL) || (provider === 'b16a' && env.B16A_BASE_URL);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((provider === 'ollama' || provider === 'litellm' || custom_http) && loopback && base.protocol === 'http:'))) throw new Error('invalid embedding url');
  if (!key && !(loopback && (provider === 'ollama' || provider === 'litellm'))) throw new Error('embedding credentials missing');
  const url = new URL(base);
  url.pathname = protocol === 'ollama' ? '/api/embed' : `${base.pathname.replace(/\/+$/, '')}/${protocol === 'gemini' ? `models/${name}:batchEmbedContents` : 'embeddings'}`;
  const fingerprint = createHash('sha256').update(JSON.stringify([provider, url.href, name])).digest('hex');

  // Leaflow shits itself over batches bigger than 10; everyone else can take 16. Keep the
  // chunk order intact when stitching vectors back together or search gets haunted.
  const batch_size = provider === 'leaflow' ? 10 : 16;
  const embed_batch = async (texts: string[], query: boolean, abort?: AbortSignal) => {
    const body = protocol === 'gemini'
      ? { requests: texts.map(text => ({ model: `models/${name}`, content: { parts: [{ text }] }, taskType: query ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' })) }
      : { model: name, input: texts };
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: abort ? AbortSignal.any([abort, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
      headers: { 'content-type': 'application/json', ...(key ? protocol === 'gemini' ? { 'x-goog-api-key': key } : { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body)
    });
    if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw new Error('embedding request failed'); }
    const reader = response.body.getReader(), parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.length; if (size > 4 * 1024 * 1024) throw new Error('embedding response too large');
        parts.push(part.value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    const data: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!data || typeof data !== 'object') throw new Error('invalid embedding response');
    const value = data as { data?: { index?: unknown; embedding?: unknown }[]; embeddings?: ({ values?: unknown } | unknown)[] };
    let vectors: unknown[];
    if (protocol === 'openai') {
      if (!Array.isArray(value.data) || value.data.length !== texts.length) throw new Error('invalid embedding response');
      vectors = new Array(texts.length);
      const seen = new Set<number>();
      for (const item of value.data) {
        if (!item || !Number.isInteger(item.index) || Number(item.index) < 0 || Number(item.index) >= texts.length || seen.has(Number(item.index))) throw new Error('invalid embedding response');
        seen.add(Number(item.index));
        vectors[Number(item.index)] = item.embedding;
      }
    } else {
      if (!Array.isArray(value.embeddings) || value.embeddings.length !== texts.length) throw new Error('invalid embedding response');
      vectors = protocol === 'gemini' ? value.embeddings.map(item => item && typeof item === 'object' && 'values' in item ? item.values : undefined) : value.embeddings;
    }
    return vectors.map(vector => {
      if (!Array.isArray(vector) || !vector.length || vector.length > 8192 || vector.some(value => typeof value !== 'number' || !Number.isFinite(value))) throw new Error('invalid embedding vector');
      const norm = Math.hypot(...vector);
      if (!Number.isFinite(norm) || !norm) throw new Error('invalid embedding vector');
      return Float32Array.from(vector, value => value / norm);
    });
  };
  const embed = async (texts: string[], query = false, abort?: AbortSignal) => {
    if (!texts.length || texts.length > 16 || texts.some(text => !text.trim())) throw new Error('invalid embedding input');
    if (texts.length <= batch_size) return await embed_batch(texts, query, abort);
    const vectors: Float32Array[] = [];
    for (let offset = 0; offset < texts.length; offset += batch_size) {
      vectors.push(...await embed_batch(texts.slice(offset, offset + batch_size), query, abort));
    }
    return vectors;
  };
  return { embed, fingerprint };
};
