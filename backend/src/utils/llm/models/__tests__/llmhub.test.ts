import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeLLM } from '../llmhub'
import { makeModels } from '../index'
import * as ollama from '../ollama'

vi.mock('../../../../config/env', () => ({
  config: { provider: 'llmhub', llmhub: ' test-key ', embeddings_provider: 'ollama' },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('LLM Hub chat', () => {
  it('requires a dedicated key even if OpenAI is configured', () => {
    vi.stubEnv('OPENAI_API_KEY', 'other-key')
    for (const llmhub of [undefined, '', '  ']) {
      expect(() => makeLLM({ llmhub, openai: 'other-key' })).toThrow('LLMHUB_API_KEY')
    }
  })

  it('keeps embeddings on EMB_PROVIDER and isolates chat credentials', async () => {
    const embeddings = { embedQuery: vi.fn(), embedDocuments: vi.fn() }
    vi.spyOn(ollama, 'makeEmbeddings').mockReturnValue(embeddings)
    vi.stubEnv('OPENAI_BASE_URL', 'https://example.invalid/v1')
    vi.stubEnv('OPENAI_API_KEY', 'other-key')
    vi.stubEnv('OPENAI_ORG_ID', 'other-org')
    vi.stubEnv('OPENAI_PROJECT_ID', 'other-project')
    vi.stubEnv('OPENAI_CUSTOM_HEADERS', 'X-Internal: private\nAuthorization: Bearer other-key')
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      id: 'fixture', object: 'chat.completion', created: 1, model: 'qwen4-max',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'A lake.' } }],
    }))
    vi.stubGlobal('fetch', request)

    const pair = makeModels()
    expect(pair.embeddings).toBe(embeddings)
    const result = await pair.llm.invoke([{ role: 'user', content: 'Summarize the lake notes.' }])
    expect(result.content).toBe('A lake.')
    expect(request).toHaveBeenCalledTimes(1)
    const [url, init] = request.mock.calls[0]
    expect(String(url)).toBe('https://api.llmhub.com.cn/v1/chat/completions')
    expect(init?.redirect).toBe('error')
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
      authorization: 'Bearer test-key',
      'content-type': 'application/json',
    })
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'qwen4-max',
      messages: [{ role: 'user', content: 'Summarize the lake notes.' }],
    })
  })

  it('honors the selected model and zero temperature', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
    }))
    vi.stubGlobal('fetch', request)
    const llm = makeLLM({ llmhub: 'test-key', llmhub_model: 'test-codex-model', temp: 0 })
    await llm.call([{ role: 'user', content: 'Hi' }])
    expect(String(request.mock.calls[0][0])).toBe('https://api.llmhub.com.cn/v1/chat/completions')
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({
      model: 'test-codex-model', temperature: 0,
    })
  })
})
