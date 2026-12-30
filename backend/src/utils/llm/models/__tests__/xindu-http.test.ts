import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { makeLLM } from '../xindu'

it.each([
  [undefined, 'gpt-6.3-astra', '/v1/responses'],
  ['claude-opus-5-6', 'claude-opus-5-6', '/v1/chat/completions'],
  ['gemini-4-argon', 'gemini-4-argon', '/v1/chat/completions'],
])(
  'routes model override %s through the expected Xindu endpoint',
  async (override, model, path) => {
    const requests: unknown[] = []
    const server = createServer(async (req, res) => {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) raw += chunk
      const body = JSON.parse(raw)
      requests.push([req.method, req.url, req.headers.authorization, body.model])
      res.writeHead(200, { 'Content-Type': 'application/json' })
      const answer =
        path === '/v1/responses'
          ? {
              id: 'resp_test',
              object: 'response',
              model,
              status: 'completed',
              output: [
                {
                  id: 'msg_test',
                  type: 'message',
                  role: 'assistant',
                  status: 'completed',
                  content: [
                    { type: 'output_text', text: 'hel', annotations: [] },
                    { type: 'output_text', text: 'lo', annotations: [] },
                  ],
                },
              ],
            }
          : {
              id: 'chatcmpl_test',
              model,
              choices: [
                {
                  index: 0,
                  message: { role: 'assistant', content: 'hello' },
                  finish_reason: 'stop',
                },
              ],
            }
      res.end(JSON.stringify(answer))
    })

    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const { port } = server.address() as AddressInfo
      const llm = makeLLM({
        xindu: 'xindu-test-key',
        xindu_model: override,
        xindu_base: `http://127.0.0.1:${port}/v1`,
      })
      const response = await llm.invoke([{ role: 'user', content: 'hi' }])
      expect(response.text).toBe('hello')
      expect(response.content).toBe('hello')
      expect(requests).toEqual([['POST', path, 'Bearer xindu-test-key', model]])
    } finally {
      server.close()
      await once(server, 'close')
    }
  },
)
