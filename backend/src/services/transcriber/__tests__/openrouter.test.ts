import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../config/env', () => ({
  config: {
    openai: '',
    openrouter: 'sk-or-test',
    openrouter_model: 'openai/gpt-4o-mini',
    openrouter_stt_model: 'openai/whisper-large-v3-turbo',
    eleven_api_key: '',
    google_creds: '',
  },
}))

import { OPENROUTER_BASE_URL, OPENROUTER_HEADERS } from '../../../utils/llm/models/openrouter'
import { transcribeAudio, transcribeWithOpenRouter } from '../index'

describe('OpenRouter STT transcriber', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lazily initializes OpenAI so non-OpenAI transcription works without OPENAI_API_KEY', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagelm-or-stt-'))
    const audioPath = path.join(tmpDir, 'sample.mp3')
    fs.writeFileSync(audioPath, Buffer.from([1, 2, 3, 4]))

    const fetchMock = vi.fn(async () =>
      Response.json({ text: 'Hello from OpenRouter STT.' }),
    )
    vi.stubGlobal('fetch', fetchMock)

    try {
      const result = await transcribeAudio(audioPath, 'openrouter')
      expect(result).toEqual({
        text: 'Hello from OpenRouter STT.',
        provider: 'openrouter',
      })
      expect(fetchMock).toHaveBeenCalledOnce()
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe(`${OPENROUTER_BASE_URL}/audio/transcriptions`)
      expect(init.method).toBe('POST')
      expect(init.headers).toMatchObject({
        Authorization: 'Bearer sk-or-test',
        ...OPENROUTER_HEADERS,
      })
      const form = init.body as FormData
      expect(form).toBeInstanceOf(FormData)
      expect(form.get('model')).toBe('openai/whisper-large-v3-turbo')
      expect(form.get('file')).toBeInstanceOf(Blob)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('propagates HTTP error details on failed transcription', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagelm-or-stt-err-'))
    const audioPath = path.join(tmpDir, 'sample.mp3')
    fs.writeFileSync(audioPath, Buffer.from([1, 2, 3]))
    const fetchMock = vi.fn(async () => new Response('unauthorized', { status: 401 }))

    try {
      await expect(
        transcribeWithOpenRouter(audioPath, { fetchImpl: fetchMock as typeof fetch }),
      ).rejects.toThrow('OpenRouter transcription failed: OpenRouter API error (401): unauthorized')
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
