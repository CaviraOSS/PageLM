import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.droprouter?.trim()) throw new Error('Set DROPROUTER_API_KEY to use DropRouter chat')
  const m = new ChatOpenAI({
    model: cfg.droprouter_model || 'deepseek-v4.1-flash',
    apiKey: cfg.droprouter.trim(),
    configuration: {
      baseURL: cfg.droprouter_base || 'https://droprouter.com/v1',
    },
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
