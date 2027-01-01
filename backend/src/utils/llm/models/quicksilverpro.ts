import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.quicksilverpro?.trim()) throw new Error('Set QUICKSILVERPRO_API_KEY to use QuickSilver Pro chat')
  const m = new ChatOpenAI({
    model: cfg.quicksilverpro_model || 'deepseek-v4.1-flash-1214',
    apiKey: cfg.quicksilverpro.trim(),
    configuration: {
      baseURL: cfg.quicksilverpro_base || 'https://api.quicksilverpro.io/v1',
      // Keep OPENAI_ORG_ID / OPENAI_PROJECT_ID headers off QuickSilver Pro requests.
      organization: null,
      project: null,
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
