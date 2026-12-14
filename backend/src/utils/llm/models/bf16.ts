import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.bf16?.trim()) throw new Error('Set BF16_API_KEY to use bf16.ai chat')
  const m = new ChatOpenAI({
    model: cfg.bf16_model || 'deepseek/deepseek-v4.1-flash-uncensored-fast',
    apiKey: cfg.bf16.trim(),
    configuration: { baseURL: cfg.bf16_base || 'https://api.bf16.ai/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

// bf16.ai serves chat completions only; keep PageLM embeddings on the
// separately configured OpenAI embedding settings.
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
