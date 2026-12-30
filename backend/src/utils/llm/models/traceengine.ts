import { ChatOpenAI } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  const m = new ChatOpenAI({
    model: cfg.traceengine_model || 'default',
    // Use a placeholder to keep the SDK from sending OPENAI_API_KEY to the local server.
    apiKey: cfg.traceengine || 'no-key',
    configuration: { baseURL: cfg.traceengine_base || 'http://127.0.0.1:47631/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

export const makeEmbeddings: MkEmb = () => {
  // PageLM uses Trace Engine for chat only, so the factory falls back to EMB_PROVIDER.
  throw new Error('traceengine_chat_only')
}
