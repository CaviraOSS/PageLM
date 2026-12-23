import { afterEach, expect, it, vi } from 'vitest'
import { makeLLM } from '../minimax'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['MiniMax-M4', undefined, 1],
  ['MiniMax-M4', 0, 1],
  ['MiniMax-M2.7', 0.3, 0.3],
  [undefined, undefined, 0.7],
] as const)('sends the expected sampling temperature for model %s and input %s', async (model, temp, expected) => {
  let request: Request | undefined
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    request = new Request(input, init)
    return Response.json({
      id: 'completion-test', object: 'chat.completion', created: 0, model: model ?? 'MiniMax-M3',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'hello' } }],
    })
  })

  const llm = makeLLM({ minimax: 'test', minimax_model: model, temp })
  await llm.invoke([{ role: 'user', content: 'hello' }])

  expect(request?.url).toBe('https://api.minimax.io/v1/chat/completions')
  expect(await request?.json()).toMatchObject({ model: model ?? 'MiniMax-M3', temperature: expected })
})
