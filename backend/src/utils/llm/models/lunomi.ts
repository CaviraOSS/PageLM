import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.lunomi?.trim()) throw new Error('Set LUNOMI_API_KEY to use Lunomi chat')
  const m = new ChatOpenAI({
    model: cfg.lunomi_model || 'qwen4-35b-a3b-uncensored-nothink',
    apiKey: cfg.lunomi.trim(),
    configuration: { baseURL: cfg.lunomi_base || 'https://api.lunomi.io/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

// Keep the existing PageLM embedding index on its OpenAI embedding model.
export const makeEmbeddings: MkEmb = (cfg: any): EmbeddingsLike => {
  return new OpenAIEmbeddings({
    model: cfg.openai_embed_model || 'text-embedding-3-large',
    apiKey: cfg.openai || process.env.OPENAI_API_KEY,
  })
}
