import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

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

import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { makeLLM, makeEmbeddings } from '../infer'

describe('Infer LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should create a ChatOpenAI instance with Infer defaults', () => {
    const llm = makeLLM({ infer: 'test-key' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'infer/claude-sonnet-5-5:low-cost',
        apiKey: 'test-key',
        configuration: {
          baseURL: 'https://infer.flow7.org/v1',
          organization: null,
          project: null,
        },
      }),
    )
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use configured model and base URL', () => {
    makeLLM({
      infer: 'key',
      infer_model: 'infer/gpt-6.2-sol:low-cost',
      infer_base: 'https://gateway.example.test/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'infer/gpt-6.2-sol:low-cost',
        configuration: expect.objectContaining({ baseURL: 'https://gateway.example.test/v1' }),
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ infer: 'key', temp: 0.2, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, maxTokens: 1024 }),
    )
  })

  it('should refuse to start without an Infer key, even when OPENAI_API_KEY is set', () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-key')

    expect(() => makeLLM({})).toThrow('INFER_API_KEY')
    expect(() => makeLLM({ infer: '' })).toThrow('INFER_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
  })

  it('should create embeddings with the OpenAI settings', () => {
    makeEmbeddings({ openai: 'openai-key' })

    expect(OpenAIEmbeddings).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'text-embedding-3-large',
        apiKey: 'openai-key',
      }),
    )
  })
})
