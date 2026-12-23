import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  const model = cfg.minimax_model || 'MiniMax-M3'
  // MiniMax-M4 has a fixed sampling temperature of 1.
  const temperature = model === 'MiniMax-M4' ? 1 : Math.max(0, Math.min(cfg.temp ?? 0.7, 1))
  const m = new ChatOpenAI({
    model,
    apiKey: cfg.minimax || process.env.MINIMAX_API_KEY,
    configuration: { baseURL: 'https://api.minimax.io/v1' },
    temperature,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

export const makeEmbeddings: MkEmb = (cfg: any): EmbeddingsLike => {
  return new OpenAIEmbeddings({
    model: cfg.openai_embed_model || 'text-embedding-3-large',
    apiKey: cfg.openai || process.env.OPENAI_API_KEY,
  })
}
