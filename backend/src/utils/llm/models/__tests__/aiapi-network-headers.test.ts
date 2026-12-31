import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { makeLLM, makeEmbeddings } from '../aiapi-network'

const reply = {
  object: 'list',
  data: [{ object: 'embedding', index: 0, embedding: [0.1, 0.2] }],
  choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
}

describe('AI API (aiapi.network) request headers', () => {
  const sent: Headers[] = []

  beforeEach(() => {
    sent.length = 0
    vi.stubEnv('OPENAI_API_KEY', 'openai-key')
    vi.stubEnv('OPENAI_ORGANIZATION', 'org-other')
    vi.stubEnv('OPENAI_ORG_ID', 'org-other')
    vi.stubEnv('OPENAI_PROJECT_ID', 'proj-other')
    vi.stubEnv('OPENAI_CUSTOM_HEADERS', 'X-Other-Secret: other\nAuthorization: Bearer other')
    vi.stubGlobal('fetch', async (_url: any, init: any) => {
      sent.push(new Headers(init.headers))
      return new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } })
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('carry only the AI API key, not OpenAI account settings from the environment', async () => {
    const cfg = { aiapi: 'aiapi-key', aiapi_embed_model: 'text-embedding-3-small' }
    await makeLLM(cfg).invoke([{ role: 'user', content: 'hi' }] as any)
    await makeEmbeddings(cfg).embedQuery('hi')

    expect(sent).toHaveLength(2)
    for (const headers of sent) {
      expect(headers.get('authorization')).toBe('Bearer aiapi-key')
      expect(headers.get('x-title')).toBe('PageLM')
      for (const name of ['openai-organization', 'openai-project', 'x-other-secret']) {
        expect(headers.has(name)).toBe(false)
      }
    }
  })
})
