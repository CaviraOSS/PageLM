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
import { makeLLM, makeEmbeddings } from '../anubisrouter'

describe('Anubis Router LLM provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('requires its own chat key even when an OpenAI key is set', () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-env-key')
    expect(() => makeLLM({ openai: 'fixture', anubisrouter: ' ' })).toThrow('ANUBIS_ROUTER_API_KEY')
    expect(() => makeLLM({ openai: 'fixture' })).toThrow('ANUBIS_ROUTER_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
  })

  it('should create a ChatOpenAI instance with Anubis Router defaults', () => {
    const llm = makeLLM({ anubisrouter: ' test-key ' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'deepseek/deepseek-v4.1-flash',
        apiKey: 'test-key',
        configuration: { baseURL: 'https://api.anubisrouter.com/v1' },
      }),
    )
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use configured model and base URL', () => {
    makeLLM({
      anubisrouter: 'key',
      anubisrouter_model: 'openai/gpt-6-luna',
      anubisrouter_base: 'https://gateway.example.test/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'openai/gpt-6-luna',
        configuration: { baseURL: 'https://gateway.example.test/v1' },
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ anubisrouter: 'key', temp: 0.2, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, maxTokens: 1024 }),
    )
  })

  it('should create embeddings with the OpenAI settings', () => {
    vi.stubEnv('OPENAI_EMBED_BASE_URL', '')
    makeEmbeddings({ anubisrouter: 'separate-chat-key', openai: 'openai-key' })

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
      anubisrouter: 'separate-chat-key',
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
