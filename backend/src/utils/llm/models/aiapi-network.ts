import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const AIAPI_BASE_URL = 'https://api.aiapi.network/v1'
// Shows requests as PageLM in the logs of the key's owner.
export const AIAPI_HEADERS = { 'X-Title': 'PageLM' } as const

const connection = (cfg: any) => ({
  baseURL: cfg.aiapi_base || AIAPI_BASE_URL,
  defaultHeaders: { ...AIAPI_HEADERS },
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
