import { afterEach, expect, it, vi } from 'vitest'
import { OpenAIEmbeddings } from '@langchain/openai'
import { makeEmbeddings } from '../openai'

vi.mock('@langchain/openai', () => ({ OpenAIEmbeddings: vi.fn() }))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

it('uses the dedicated embedding key even when chat is also configured', () => {
  makeEmbeddings({ openai: 'chat-key', openai_embed: 'embedding-key' })
  expect(OpenAIEmbeddings).toHaveBeenCalledWith(
    expect.objectContaining({ apiKey: 'embedding-key' }),
  )
})

it('keeps the existing chat key fallback when there is no dedicated key', () => {
  vi.stubEnv('OPENAI_EMBED_API_KEY', '')
  makeEmbeddings({ openai: 'chat-key' })
  expect(OpenAIEmbeddings).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'chat-key' }))
})
