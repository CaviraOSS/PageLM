import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  const apiKey = cfg.infer || ''
  // Fail here rather than let the OpenAI client look for OPENAI_API_KEY.
  if (!apiKey) throw new Error('INFER_API_KEY is not set (LLM_PROVIDER=infer)')
  const m = new ChatOpenAI({
    model: cfg.infer_model || 'infer/claude-sonnet-5-5:low-cost',
    apiKey,
    configuration: {
      baseURL: cfg.infer_base || 'https://infer.flow7.org/v1',
      // Keep OPENAI_ORGANIZATION / OPENAI_ORG_ID / OPENAI_PROJECT_ID headers off Infer requests.
      organization: null,
      project: null,
    },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

// Infer is used here for chat completions only, so embeddings fall back to
// the OpenAI settings, the same way the other chat-only gateways here do.
export const makeEmbeddings: MkEmb = (cfg: any): EmbeddingsLike => {
  return new OpenAIEmbeddings({
    model: cfg.openai_embed_model || 'text-embedding-3-large',
    apiKey: cfg.openai || process.env.OPENAI_API_KEY,
  })
}
