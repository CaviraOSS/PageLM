import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const AIAPI_BASE_URL = 'https://api.aiapi.network/v1'
// Shows requests as PageLM in the logs of the key's owner.
export const AIAPI_HEADERS = { 'X-Title': 'PageLM' } as const

// The OpenAI client adds the headers in OPENAI_CUSTOM_HEADERS to every request, and LangChain
// has no option to turn that off. They are meant for OpenAI, so take them out again here.
const fetchWithoutOpenAIHeaders: typeof fetch = (url, init) => {
  const headers = new Headers(init?.headers)
  for (const line of (process.env.OPENAI_CUSTOM_HEADERS || '').split('\n')) {
    const colon = line.indexOf(':')
    const name = line.slice(0, colon).trim()
    if (colon > 0 && headers.get(name) === line.slice(colon + 1).trim()) headers.delete(name)
  }
  return fetch(url, { ...init, headers })
}

const connection = (cfg: any) => ({
  baseURL: cfg.aiapi_base || AIAPI_BASE_URL,
  // Keep OPENAI_ORGANIZATION / OPENAI_ORG_ID / OPENAI_PROJECT_ID headers off AI API requests.
  organization: null,
  project: null,
  // The key is repeated here because OPENAI_CUSTOM_HEADERS may set Authorization too.
  defaultHeaders: { Authorization: `Bearer ${cfg.aiapi.trim()}`, ...AIAPI_HEADERS },
  fetch: fetchWithoutOpenAIHeaders,
})

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.aiapi?.trim()) throw new Error('Set AI_API_KEY to use AI API (aiapi.network) chat')
  const m = new ChatOpenAI({
    model: cfg.aiapi_model || 'deepseek-v4.1-flash-1214',
    apiKey: cfg.aiapi.trim(),
    configuration: connection(cfg),
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

export const makeEmbeddings: MkEmb = (cfg: any): EmbeddingsLike => {
  // Without an embedding model the factory falls back to EMB_PROVIDER.
  if (!cfg.aiapi_embed_model) throw new Error('Set AI_API_EMBED_MODEL to use AI API (aiapi.network) embeddings')
  if (!cfg.aiapi?.trim()) throw new Error('Set AI_API_KEY to use AI API (aiapi.network) embeddings')
  return new OpenAIEmbeddings({
    model: cfg.aiapi_embed_model,
    apiKey: cfg.aiapi.trim(),
    configuration: connection(cfg),
  })
}
