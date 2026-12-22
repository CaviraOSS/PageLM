import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM, MkEmb, EmbeddingsLike } from './types'

export const makeLLM: MkLLM = (cfg: any) => {
  if (!cfg.hopscotch?.trim()) throw new Error('Set HOPSCOTCH_API_KEY to use Hopscotch chat')
  const m = new ChatOpenAI({
    model: cfg.hopscotch_model || 'z-ai/glm-5.3',
    apiKey: cfg.hopscotch.trim(),
    configuration: { baseURL: cfg.hopscotch_base || 'https://api.hopscotchlabs.ai/v1' },
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
  })
  return wrapChat(m)
}

// Embeddings use the separately configured OpenAI embedding settings. To embed
// through Hopscotch as well, set OPENAI_EMBED_BASE_URL and OPENAI_EMBED_API_KEY to
// the Hopscotch base URL and key, and OPENAI_EMBED_MODEL to a Hopscotch embedding
// model such as cohere/embed-english-v3.0.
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
