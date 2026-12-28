import { afterEach, expect, it, vi } from 'vitest'
import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import { makeModels } from '../index'
import { makeLLM } from '../xindu'

vi.mock('@langchain/openai', () => ({
  ChatOpenAI: vi.fn(),
  OpenAIEmbeddings: vi.fn(),
}))
vi.mock('../../../../config/env', () => ({
  config: { provider: 'xindu', xindu: ' xindu-key ', openai_embed: 'embedding-key' },
}))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

it('selects Xindu for chat and keeps embedding credentials separate', () => {
  makeModels()
  expect(ChatOpenAI).toHaveBeenCalledWith(
    expect.objectContaining({
      model: 'gpt-6.3-astra',
      apiKey: 'xindu-key',
      useResponsesApi: true,
      configuration: expect.objectContaining({ baseURL: 'https://xindu.xyz/v1' }),
    }),
  )
  expect(OpenAIEmbeddings).toHaveBeenCalledWith(
    expect.objectContaining({ apiKey: 'embedding-key' }),
  )
})

it.each([undefined, '', '   '])(
  'rejects a missing or blank Xindu key (%s) before creating a client',
  (xindu) => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-test-key')
    expect(() => makeLLM({ xindu })).toThrow('XINDU_API_KEY')
    expect(ChatOpenAI).not.toHaveBeenCalled()
  },
)
