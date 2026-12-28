import { ChatOpenAI } from '@langchain/openai'
import { wrapChat } from './util'
import type { MkEmb, MkLLM, Msg } from './types'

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
  const chat = wrapChat(llm)
  const invoke = async (messages: Msg[]) => {
    const reply = await chat.invoke(messages)
    // Studio and ExamLab read content as a string. Responses can return several text blocks.
    if (Array.isArray(reply.content)) reply.content = reply.text
    return reply
  }
  return { invoke, call: invoke }
}

export const makeEmbeddings: MkEmb = () => {
  // Chat-only providers defer to the model factory's EMB_PROVIDER selection.
  throw new Error('xindu_chat_only')
}
