import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@langchain/openai', () => {
  const MockChatOpenAI = vi.fn(function (this: any, opts: any) {
    this.invoke = vi.fn().mockResolvedValue({ content: 'ok' })
    this._opts = opts
  })
  const MockOpenAIEmbeddings = vi.fn(function (this: any, opts: any) {
    this.embedDocuments = vi.fn().mockResolvedValue([[0.1, 0.2]])
    this.embedQuery = vi.fn().mockResolvedValue([0.1, 0.2])
    this._opts = opts
  })
  return { ChatOpenAI: MockChatOpenAI, OpenAIEmbeddings: MockOpenAIEmbeddings }
})

import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import {
  makeEmbeddings,
  makeLLM,
  OPENROUTER_BASE_URL,
  OPENROUTER_HEADERS,
} from '../openrouter'

describe('OpenRouter LLM and embeddings provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('configures ChatOpenAI with OpenRouter baseURL and attribution headers', () => {
    const llm = makeLLM({ openrouter: 'sk-or-test', openrouter_model: 'openai/gpt-4o-mini' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'openai/gpt-4o-mini',
        apiKey: 'sk-or-test',
        configuration: {
          baseURL: OPENROUTER_BASE_URL,
          defaultHeaders: OPENROUTER_HEADERS,
        },
      }),
    )
    expect(typeof llm.invoke).toBe('function')
  })

  it('configures OpenAIEmbeddings with OpenRouter baseURL and attribution headers', () => {
    makeEmbeddings({ openrouter: 'sk-or-test' })

    expect(OpenAIEmbeddings).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'text-embedding-3-large',
        apiKey: 'sk-or-test',
        configuration: {
          baseURL: OPENROUTER_BASE_URL,
          defaultHeaders: OPENROUTER_HEADERS,
        },
      }),
    )
  })
})
