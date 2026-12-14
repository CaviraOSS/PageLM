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
import { makeLLM, makeEmbeddings } from '../rapidmlx'

describe('Rapid-MLX LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should create a ChatOpenAI instance with keyless Rapid-MLX defaults', () => {
    const llm = makeLLM({})

    expect(ChatOpenAI).toHaveBeenCalledWith({
      model: 'default',
      apiKey: 'no-key',
      configuration: { baseURL: 'http://localhost:8000/v1' },
      temperature: 0.7,
      maxTokens: undefined,
    })
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use the configured key, model and base URL', () => {
    makeLLM({
      rapidmlx: 'test-key',
      rapidmlx_model: 'qwen3.5-4b-4bit',
      rapidmlx_base: 'http://localhost:9000/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'qwen3.5-4b-4bit',
        apiKey: 'test-key',
        configuration: { baseURL: 'http://localhost:9000/v1' },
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
    expect(() => makeEmbeddings({})).toThrow('rapidmlx_chat_only')
  })

  it.each(['rapidmlx', 'rapid-mlx'])('should select Rapid-MLX for %s', (provider) => {
    config.provider = provider
    makeModels()

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ configuration: { baseURL: 'http://localhost:8000/v1' } }),
    )
  })
})
