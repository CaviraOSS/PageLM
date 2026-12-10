import { OPENROUTER_BASE_URL, OPENROUTER_HEADERS } from '../llm/models/openrouter'

export const DEFAULT_OPENROUTER_TTS_MODEL = 'hexgrad/kokoro-82m'
export const DEFAULT_OPENROUTER_VOICE_A = 'af_heart'
export const DEFAULT_OPENROUTER_VOICE_B = 'am_adam'

export type OpenRouterTtsSettings = {
  apiKey: string
  model?: string
  voice?: string
  baseUrl?: string
}

export async function requestOpenRouterTts(
  text: string,
  settings: OpenRouterTtsSettings,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  const apiKey = (settings.apiKey || '').trim()
  if (!apiKey) throw new Error('openrouter_api_key_missing')
  if (!text || !text.trim()) throw new Error('openrouter_text_missing')

  const base = (settings.baseUrl || OPENROUTER_BASE_URL).replace(/\/$/, '')
  const model = (settings.model || DEFAULT_OPENROUTER_TTS_MODEL).trim() || DEFAULT_OPENROUTER_TTS_MODEL
  const voice = (settings.voice || DEFAULT_OPENROUTER_VOICE_A).trim() || DEFAULT_OPENROUTER_VOICE_A

  const response = await fetchImpl(`${base}/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
      ...OPENROUTER_HEADERS,
    },
    body: JSON.stringify({
      model,
      input: text,
      voice,
      response_format: 'mp3',
    }),
    signal: AbortSignal.timeout(120_000),
  })

  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).trim().slice(0, 200)
    } catch {
      detail = ''
    }
    throw new Error(`openrouter_tts_http_${response.status}${detail ? `: ${detail}` : ''}`)
  }

  const audio = new Uint8Array(await response.arrayBuffer())
  if (audio.length === 0) throw new Error('openrouter_tts_empty_audio')
  return audio
}
