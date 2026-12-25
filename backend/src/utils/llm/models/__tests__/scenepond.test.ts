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
import { makeLLM, makeEmbeddings } from '../scenepond'

describe('Scenepond LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('requires its own chat key even when an OpenAI key is set', () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-env-key')
    expect(() => makeLLM({ openai: 'fixture', scenepond: ' ' })).toThrow('SCENEPOND_API_KEY')
    expect(() => makeLLM({ openai: 'fixture' })).toThrow('SCENEPOND_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
  })

  it('should create a ChatOpenAI instance with Scenepond defaults', () => {
    const llm = makeLLM({ scenepond: ' test-key ' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'deepseek-flash',
        apiKey: 'test-key',
        configuration: { baseURL: 'https://open.scenepond.ai/v1' },
      }),
    )
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use configured model and base URL', () => {
    makeLLM({
      scenepond: 'key',
      scenepond_model: 'gpt-6.1-sol',
      scenepond_base: 'https://gateway.example.test/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-6.1-sol',
        configuration: { baseURL: 'https://gateway.example.test/v1' },
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ scenepond: 'key', temp: 0.2, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, maxTokens: 1024 }),
    )
  })

  it('should create embeddings with the OpenAI settings', () => {
    vi.stubEnv('OPENAI_EMBED_BASE_URL', '')
    makeEmbeddings({ scenepond: 'separate-chat-key', openai: 'openai-key' })

    expect(OpenAIEmbeddings).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'text-embedding-3-large',
        apiKey: 'openai-key',
      }),
    )
  })

  it('should support dedicated OPENAI_EMBED_API_KEY and OPENAI_EMBED_BASE_URL', () => {
    vi.stubEnv('OPENAI_EMBED_BASE_URL', 'https://embed.example.test/v1')
    makeEmbeddings({
      scenepond: 'separate-chat-key',
      openai: 'openai-key',
      openai_embed: 'embed-key',
      openai_embed_model: 'text-embedding-3-small',
    })

    expect(OpenAIEmbeddings).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'text-embedding-3-small',
        apiKey: 'embed-key',
        configuration: { baseURL: 'https://embed.example.test/v1' },
      }),
    )
  })
})
