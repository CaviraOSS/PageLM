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
import { makeLLM, makeEmbeddings } from '../quicksilverpro'

describe('QuickSilver Pro LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('requires its own chat key even when an OpenAI key is set', () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-env-key')
    expect(() => makeLLM({ openai: 'fixture', quicksilverpro: ' ' })).toThrow('QUICKSILVERPRO_API_KEY')
    expect(() => makeLLM({ openai: 'fixture' })).toThrow('QUICKSILVERPRO_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
  })

  it('should create a ChatOpenAI instance with QuickSilver Pro defaults', () => {
    const llm = makeLLM({ quicksilverpro: ' test-key ' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'deepseek-v4.1-flash-1214',
        apiKey: 'test-key',
        configuration: { baseURL: 'https://api.quicksilverpro.io/v1', organization: null, project: null },
      }),
    )
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use configured model and base URL', () => {
    makeLLM({
      quicksilverpro: 'key',
      quicksilverpro_model: 'glm-5.4',
      quicksilverpro_base: 'https://gateway.example.test/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'glm-5.4',
        configuration: { baseURL: 'https://gateway.example.test/v1', organization: null, project: null },
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ quicksilverpro: 'key', temp: 0.2, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, maxTokens: 1024 }),
    )
  })

  it('should create embeddings with the OpenAI settings', () => {
    vi.stubEnv('OPENAI_EMBED_BASE_URL', '')
    makeEmbeddings({ quicksilverpro: 'separate-chat-key', openai: 'openai-key' })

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
      quicksilverpro: 'separate-chat-key',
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
