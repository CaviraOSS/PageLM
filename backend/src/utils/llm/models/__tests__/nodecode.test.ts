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
    provider: 'nodecode',
    embeddings_provider: 'openai',
    nodecode: 'test-key',
  },
}))

import { ChatOpenAI } from '@langchain/openai'
import { makeModels } from '../index'

describe('Nodecode LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates a Nodecode chat model with the default model and endpoint', () => {
    makeModels()

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'nodecode-cyber-v1',
        apiKey: 'test-key',
        configuration: { baseURL: 'https://api.nodecode.ai/v1' },
      }),
    )
  })
})
