import { ChatOpenAI } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkLLM } from './types'

export { makeEmbeddings } from './openai'

const XINDU_BASE_URL = 'https://xindu.xyz/v1'
const XINDU_DEFAULT_MODEL = 'gpt-6.3-astra'

export const makeLLM: MkLLM = (cfg) => {
  const apiKey = cfg.xindu?.trim()
  if (!apiKey) throw new Error('XINDU_API_KEY is not set (LLM_PROVIDER=xindu)')

  const model = cfg.xindu_model?.trim() || XINDU_DEFAULT_MODEL
  const llm = new ChatOpenAI({
    model,
    apiKey,
    useResponsesApi: model === XINDU_DEFAULT_MODEL,
    maxTokens: cfg.max_tokens,
    configuration: {
      baseURL: cfg.xindu_base?.trim() || XINDU_BASE_URL,
      organization: null,
      project: null,
    },
  })
  return wrapChat(llm)
}
