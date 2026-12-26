import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@langchain/openai', () => {
  const MockChatOpenAI = vi.fn(function (this: any, opts: any) {
    this.invoke = vi.fn().mockResolvedValue({ content: 'mock response' })
    this._opts = opts
  })
  const MockOpenAIEmbeddings = vi.fn(function (this: any, opts: any) {
    this.embedDocuments = vi.fn().mockResolvedValue([[0.1, 0.2]])
    this.embedQuery = vi.fn().mockResolvedValue([0.1, 0.2])
    this._opts = opts
  })
  return { ChatOpenAI: MockChatOpenAI, OpenAIEmbeddings: MockOpenAIEmbeddings }
})

vi.mock('../../../../config/env', () => ({
  config: {
    provider: 'infistar',
    embeddings_provider: 'openai',
    infistar: 'test-key',
  },
}))

import { ChatOpenAI } from '@langchain/openai'
import { makeModels } from '../index'

describe('Infistar LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates an Infistar chat model with the default model and endpoint', () => {
    makeModels()

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'deepseek-v4.1-flash',
        apiKey: 'test-key',
        configuration: { baseURL: 'https://infistar.cc/v1' },
      }),
    )
  })
})
