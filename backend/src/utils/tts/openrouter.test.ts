import { describe, expect, it, vi } from 'vitest'
import { OPENROUTER_BASE_URL, OPENROUTER_HEADERS } from '../llm/models/openrouter'
import {
  DEFAULT_OPENROUTER_TTS_MODEL,
  DEFAULT_OPENROUTER_VOICE_A,
  requestOpenRouterTts,
} from './openrouter'

describe('OpenRouter TTS helper', () => {
  it('posts to /audio/speech with attribution headers and returns MP3 bytes', async () => {
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 0x04])
    const fetchMock = vi.fn(async () => new Response(mp3, { status: 200 }))

    const out = await requestOpenRouterTts(
      'Welcome to PageLM.',
      { apiKey: 'sk-or-test' },
      fetchMock as typeof fetch,
    )

    expect(out).toEqual(mp3)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${OPENROUTER_BASE_URL}/audio/speech`)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer sk-or-test',
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
      ...OPENROUTER_HEADERS,
    })
    expect(JSON.parse(String(init.body))).toEqual({
      model: DEFAULT_OPENROUTER_TTS_MODEL,
      input: 'Welcome to PageLM.',
      voice: DEFAULT_OPENROUTER_VOICE_A,
      response_format: 'mp3',
    })
  })

  it('rejects missing key, HTTP failures, and empty audio payloads', async () => {
    await expect(requestOpenRouterTts('hi', { apiKey: '' })).rejects.toThrow(
      'openrouter_api_key_missing',
    )

    const errFetch = vi.fn(async () => new Response('invalid voice', { status: 400 }))
    await expect(
      requestOpenRouterTts('hi', { apiKey: 'sk-or-test' }, errFetch as typeof fetch),
    ).rejects.toThrow('openrouter_tts_http_400: invalid voice')

    const emptyFetch = vi.fn(async () => new Response(new Uint8Array([]), { status: 200 }))
    await expect(
      requestOpenRouterTts('hi', { apiKey: 'sk-or-test' }, emptyFetch as typeof fetch),
    ).rejects.toThrow('openrouter_tts_empty_audio')
  })
})
