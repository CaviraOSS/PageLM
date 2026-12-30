import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@langchain/openai', () => ({
  ChatOpenAI: vi.fn(function (this: any) {
    this.invoke = vi.fn().mockResolvedValue({ content: 'mock response' })
  }),
}))

vi.mock('../openai', () => ({ makeEmbeddings: vi.fn() }))
vi.mock('../../../../config/env', () => ({
  config: { provider: '', embeddings_provider: 'openai' },
}))

import { ChatOpenAI } from '@langchain/openai'
import { config } from '../../../../config/env'
import { makeModels } from '../index'
import { makeLLM, makeEmbeddings } from '../traceengine'

describe('Trace Engine LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should create a ChatOpenAI instance with Trace Engine defaults', () => {
    const llm = makeLLM({})

    expect(ChatOpenAI).toHaveBeenCalledWith({
      model: 'default',
      apiKey: 'no-key',
      configuration: { baseURL: 'http://127.0.0.1:47631/v1' },
      temperature: 0.7,
      maxTokens: undefined,
    })
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use the configured key, model and base URL', () => {
    makeLLM({
      traceengine: 'test-key',
      traceengine_model: 'gemma4:e4b',
      traceengine_base: 'http://127.0.0.1:47931/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemma4:e4b',
        apiKey: 'test-key',
        configuration: { baseURL: 'http://127.0.0.1:47931/v1' },
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ temp: 0, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0, maxTokens: 1024 }),
    )
  })

  it('should throw when asked to create embeddings', () => {
    expect(() => makeEmbeddings({})).toThrow('traceengine_chat_only')
  })

  it.each(['traceengine', 'trace-engine'])('should select Trace Engine for %s', (provider) => {
    config.provider = provider
    makeModels()

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ configuration: { baseURL: 'http://127.0.0.1:47631/v1' } }),
    )
  })
})
