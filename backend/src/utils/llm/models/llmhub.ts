import { ChatOpenAICompletions } from '@langchain/openai'
import type { MkLLM, MkEmb } from './types'
import { wrapChat } from './util'

export const makeLLM: MkLLM = (cfg) => {
  const apiKey = cfg.llmhub?.trim()
  if (!apiKey) throw new Error('Set LLMHUB_API_KEY to use LLM Hub chat')

  return wrapChat(new ChatOpenAICompletions({
    apiKey,
    model: cfg.llmhub_model?.trim() || 'qwen4-max',
    temperature: cfg.temp ?? 0.7,
    maxTokens: cfg.max_tokens,
    configuration: {
      baseURL: 'https://api.llmhub.com.cn/v1',
      // The SDK inherits OpenAI organization, project and custom headers from the environment.
      // Only send the headers needed for LLM Hub chat.
      fetch: (url, init) => fetch(url, {
        ...init,
        redirect: 'error',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      }),
    },
  }))
}

export const makeEmbeddings: MkEmb = () => {
  // The factory delegates to EMB_PROVIDER for chat-only integrations.
  throw new Error('llmhub_chat_only')
}
