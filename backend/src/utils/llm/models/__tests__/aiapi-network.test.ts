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

vi.mock('../openai', () => ({
  makeLLM: vi.fn().mockReturnValue({ invoke: vi.fn(), call: vi.fn() }),
  makeEmbeddings: vi.fn().mockReturnValue({ embedDocuments: vi.fn(), embedQuery: vi.fn() }),
}))

vi.mock('../../../../config/env', () => ({
  config: { provider: 'aiapi-network', embeddings_provider: 'openai', aiapi: 'test-key' },
}))

import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { makeModels } from '../index'
import { makeLLM, makeEmbeddings } from '../aiapi-network'
import * as openai from '../openai'
import { config } from '../../../../config/env'

const connection = {
  baseURL: 'https://api.aiapi.network/v1',
  organization: null,
  project: null,
  defaultHeaders: { Authorization: 'Bearer test-key', 'X-Title': 'PageLM' },
  fetch: expect.any(Function),
}

describe('AI API (aiapi.network) provider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(config as any).aiapi_embed_model = ''
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('requires its own key even when an OpenAI key is set', () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-env-key')
    expect(() => makeLLM({ openai: 'fixture', aiapi: ' ' })).toThrow('AI_API_KEY')
    expect(() => makeLLM({ openai: 'fixture' })).toThrow('AI_API_KEY')
    expect(() => makeEmbeddings({ openai: 'fixture', aiapi_embed_model: 'text-embedding-3-small' })).toThrow('AI_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
    expect(OpenAIEmbeddings).not.toHaveBeenCalled()
  })

  it('should create a ChatOpenAI instance with AI API defaults', () => {
    const llm = makeLLM({ aiapi: ' test-key ' })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'deepseek-v4.1-flash-1214',
        apiKey: 'test-key',
        configuration: connection,
      }),
    )
    expect(typeof llm.invoke).toBe('function')
    expect(typeof llm.call).toBe('function')
  })

  it('should use configured model and base URL', () => {
    makeLLM({
      aiapi: 'key',
      aiapi_model: 'glm-5.3-flash',
      aiapi_base: 'https://gateway.example.test/v1',
    })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'glm-5.3-flash',
        configuration: {
          ...connection,
          baseURL: 'https://gateway.example.test/v1',
          defaultHeaders: { ...connection.defaultHeaders, Authorization: 'Bearer key' },
        },
      }),
    )
  })

  it('should pass temperature and max tokens through', () => {
    makeLLM({ aiapi: 'key', temp: 0.2, max_tokens: 1024 })

    expect(ChatOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, maxTokens: 1024 }),
    )
  })

  it('should keep embeddings on EMB_PROVIDER without AI_API_EMBED_MODEL', () => {
    makeModels()

    expect(ChatOpenAI).toHaveBeenCalledWith(expect.objectContaining({ configuration: connection }))
    expect(openai.makeLLM).not.toHaveBeenCalled()
    expect(openai.makeEmbeddings).toHaveBeenCalledWith(config)
    expect(OpenAIEmbeddings).not.toHaveBeenCalled()
  })

  it('should embed through AI API when AI_API_EMBED_MODEL is set', () => {
    ;(config as any).aiapi_embed_model = 'text-embedding-3-small'
    makeModels()

    expect(OpenAIEmbeddings).toHaveBeenCalledWith({
      model: 'text-embedding-3-small',
      apiKey: 'test-key',
      configuration: connection,
    })
    expect(openai.makeEmbeddings).not.toHaveBeenCalled()
  })
})
