import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const TRUSTEDROUTER_HEADERS = {
  'HTTP-Referer': 'https://github.com/CaviraOSS/PageLM',
  'X-Title': 'PageLM',
} as const

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.trustedrouter?.trim()) throw new Error('Set TRUSTEDROUTER_API_KEY to use TrustedRouter chat')
  const m = new ChatOpenAI({
    model: cfg.trustedrouter_model || 'deepseek/deepseek-v4-flash',
    apiKey: cfg.trustedrouter.trim(),
    configuration: {
      baseURL: cfg.trustedrouter_base || 'https://api.trustedrouter.com/v1',
      defaultHeaders: { ...TRUSTEDROUTER_HEADERS },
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
