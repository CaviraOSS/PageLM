import { ChatOpenAI } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  const m = new ChatOpenAI({
    model: cfg.rapidmlx_model || 'default',
    // Use a placeholder to keep the SDK from sending OPENAI_API_KEY to the local server.
    apiKey: cfg.rapidmlx || 'no-key',
    configuration: { baseURL: cfg.rapidmlx_base || 'http://localhost:8000/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

export const makeEmbeddings: MkEmb = () => {
  // PageLM uses Rapid-MLX for chat only, so the factory falls back to EMB_PROVIDER.
  throw new Error('rapidmlx_chat_only')
}
