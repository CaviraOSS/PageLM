import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.aigrow?.trim()) throw new Error('Set AIGROW_API_KEY to use AIGROW chat')
  const m = new ChatOpenAI({
    model: cfg.aigrow_model || 'claude-haiku-5.5',
    apiKey: cfg.aigrow.trim(),
    configuration: { baseURL: cfg.aigrow_base || 'https://aigrow.gg/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

// Keep PageLM embeddings on the separately configured OpenAI embedding settings.
export const makeEmbeddings: MkEmb = (cfg: any): EmbeddingsLike => {
  const baseURL = process.env.OPENAI_EMBED_BASE_URL
  return new OpenAIEmbeddings({
    model: cfg.openai_embed_model || 'text-embedding-3-large',
    apiKey:
      cfg.openai_embed ||
      cfg.openai ||
      process.env.OPENAI_EMBED_API_KEY ||
      process.env.OPENAI_API_KEY,
    ...(baseURL ? { configuration: { baseURL } } : {}),
  })
}
