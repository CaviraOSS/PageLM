import WebSocket from 'ws'

// Gradium Full-Duplex TTS: every speaker is generated in one WebSocket session, at the same
// time, so the hosts hear and react to each other instead of being stitched monologues.

// the model name the Full-Duplex TTS guide uses; single-voice models reject additional voices
const GRADIUM_DUPLEX_MODEL = 'full-duplex-tts'
// json_config.rewrite_rules values: how numbers, dates and units are expanded into words
const GRADIUM_REWRITE_RULES = ['en', 'fr', 'fr-be', 'fr-ch', 'de', 'es', 'pt', 'none']
// audio arrives as 48 kHz, 16-bit, mono PCM
const SAMPLE_RATE = 48000

// Builds the WebSocket URL from GRADIUM_HOST, a bare host such as api.gradium.ai (optionally with
// a port), and refuses anything with a protocol or a path
export function gradiumTtsUrl(host: string): string {
  const h = (host || '').trim()
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(h)) {
    throw new Error(`gradium_host_invalid: expected a host such as api.gradium.ai, got ${JSON.stringify(host)}`)
  }
  return `wss://${h}/api/speech/tts`
}

type GradiumTurn = { speaker: number; text: string }

export type GradiumTtsSettings = {
  apiKey: string
  voices: string[]
  url: string
  paddingBonus: number
  timeoutMs: number
  retries: number
  retryDelayMs: number
  // left out of the setup when unset, so the server's own defaults apply
  turnGap?: number
  // defaults to the voice's own language on the server
  rewriteRules?: string
  onProgress?: (spokenTurns: number, totalTurns: number) => void
}

// the subset of the `ws` client used here, so tests can pass a fake socket
export interface GradiumSocket {
  on(event: 'open', cb: () => void): unknown
  on(event: 'message', cb: (data: unknown) => void): unknown
  on(event: 'error', cb: (err: Error) => void): unknown
  on(event: 'close', cb: (code: number, reason: unknown) => void): unknown
  send(data: string): void
  close(): void
}
type GradiumSocketFactory = (url: string, headers: Record<string, string>) => GradiumSocket

// Opens a real connection; maxPayload 0 lifts ws's size limit on incoming messages
const defaultSocket: GradiumSocketFactory = (url, headers) => new WebSocket(url, { headers, maxPayload: 0 })

// A temporary refusal (no free worker, or all of the plan's sessions in use) that is worth retrying
class GradiumBusyError extends Error {}

// Throws on any setting outside the range Gradium accepts, so a bad value fails before connecting
function checkSettings(s: GradiumTtsSettings) {
  const pb = s.paddingBonus
  if (!(Number.isFinite(pb) && pb >= -2 && pb <= 5)) {
    throw new Error('gradium_padding_bonus_invalid: expected a number from -2 to 5')
  }
  const tg = s.turnGap
  if (tg !== undefined && !(Number.isInteger(tg) && tg >= 0 && tg <= 250)) {
    throw new Error('gradium_turn_gap_invalid: expected an integer from 0 to 250')
  }
  if (s.rewriteRules !== undefined && !GRADIUM_REWRITE_RULES.includes(s.rewriteRules)) {
    throw new Error(`gradium_rewrite_rules_invalid: expected one of ${GRADIUM_REWRITE_RULES.join(', ')}`)
  }
  if (!(Number.isFinite(s.timeoutMs) && s.timeoutMs > 0)) throw new Error('gradium_timeout_invalid: expected a positive number of ms')
  if (!(Number.isInteger(s.retries) && s.retries >= 0)) throw new Error('gradium_retries_invalid: expected a non-negative integer')
  if (!(Number.isFinite(s.retryDelayMs) && s.retryDelayMs >= 0)) throw new Error('gradium_retry_delay_invalid: expected a non-negative number of ms')
}

// Builds the first message of a session: model, voices, output format and json_config
export function buildGradiumSetup(s: GradiumTtsSettings) {
  checkSettings(s)
  const json_config: Record<string, unknown> = {
    padding_bonus: s.paddingBonus,
  }
  if (s.turnGap !== undefined) json_config.turn_gap = s.turnGap
  if (s.rewriteRules !== undefined) json_config.rewrite_rules = s.rewriteRules
  return {
    type: 'setup',
    model_name: GRADIUM_DUPLEX_MODEL,
    voice_id: s.voices[0],
    additional_voice_ids: s.voices.slice(1),
    output_format: 'pcm',
    json_config,
  }
}

// Turns a script line written in markdown into text for the model. The model reads `. , ? !`,
// `**emphasis**`, `[emotion]` tags and `[[backchannels]]`; markdown structure and quote marks make
// it stumble or pause, so they are removed.
export function toGradiumText(md: string): string {
  // <break time="1.5s"/> needs its quotes, so only the text between break tags is cleaned
  return md
    .split(/(<break\b[^>]*>)/i)
    .map((part, i) => (i % 2 ? part : cleanText(part)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

// Removes markdown, quote marks, colons and semicolons from text that has no break tags
function cleanText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]\[]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/__([^_\n]+)__/g, '**$1**')
    .replace(/["\u201C\u201D\u00AB\u00BB]/g, '')
    .replace(/\s*;\s*/g, ', ')
    // a colon between digits is a time or a ratio, such as 10:30, and is kept
    .replace(/(?<!\d)\s*:\s*|\s*:\s*(?!\d)/g, ', ')
    .replace(/\s+/g, ' ')
}

// Wraps raw 16-bit mono PCM in a 44-byte WAV header so ffmpeg can read it
export function pcmToWav(pcm: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length)
  const v = new DataView(out.buffer)
  const ascii = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i) }
  ascii(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); ascii(8, 'WAVE')
  ascii(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, SAMPLE_RATE, true); v.setUint32(28, SAMPLE_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  ascii(36, 'data'); v.setUint32(40, pcm.length, true)
  out.set(pcm, 44)
  return out
}

// Number of spoken words: whitespace-separated tokens with a letter or digit, so a lone dash or
// comma is not counted
const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
// a [[backchannel]]: a short reaction the listener says during the speaker's line
const BACKCHANNEL = /\[\[([^\]]*)\]\]/g

// Words of a line, used to estimate progress from the server's word timings: the speaker says the
// line without its tags, and a [[backchannel]] is said by the listener instead
function lineWords(text: string): { own: number; listener: number } {
  const listener = [...text.matchAll(BACKCHANNEL)].reduce((n, m) => n + countWords(m[1]), 0)
  const own = countWords(text.replace(BACKCHANNEL, ' ').replace(/<[^>]*>|\[[^\]]*\]/g, ' '))
  return { own, listener }
}

// Runs one WebSocket session for the whole script and resolves with its PCM audio. Throws
// GradiumBusyError when the server is busy, so the caller can retry.
function session(turns: GradiumTurn[], s: GradiumTtsSettings, connect: GradiumSocketFactory): Promise<Uint8Array> {
  const setup = buildGradiumSetup(s)
  return new Promise((resolve, reject) => {
    const audio: Buffer[] = []
    let done = false

    // Progress is estimated per speaker, since each word the server times carries its speaker's stream_id.
    // before[i][sp]: words speaker sp is expected to say before turn i, counting backchannels as the
    // listeners'. Turn i has started once its speaker says more than that.
    const speakers = s.voices.length
    const before: number[][] = []
    const expected = new Array<number>(speakers).fill(0)
    for (const t of turns) {
      before.push([...expected])
      const w = lineWords(t.text)
      for (let sp = 0; sp < speakers; sp++) expected[sp] += sp === t.speaker ? w.own : w.listener
    }
    const heard = new Array<number>(speakers).fill(0)
    let reported = -1

    const ws = connect(s.url, { 'x-api-key': s.apiKey })
    const timer = setTimeout(() => finish(new Error('gradium_tts_timeout')), s.timeoutMs)

    function finish(err?: Error) {
      if (done) return
      done = true
      clearTimeout(timer)
      try { ws.close() } catch { /* already closed */ }
      if (err) return reject(err)
      const pcm = Buffer.concat(audio)
      if (pcm.length === 0) return reject(new Error('gradium_tts_empty_audio'))
      // only report the last turn as done once the session has produced audio
      s.onProgress?.(turns.length, turns.length)
      resolve(new Uint8Array(pcm))
    }

    ws.on('open', () => ws.send(JSON.stringify(setup)))
    ws.on('error', (e) => finish(new Error(`gradium_tts_ws_error: ${e.message}`)))
    ws.on('close', (code) => finish(new Error(`gradium_tts_closed_early_${code}`)))

    // Counts the words of a timed word message for its speaker, then reports the turn being spoken
    function trackProgress(msg: any) {
      if (!s.onProgress) {
        return
      }
      const sp = Number(msg.stream_id ?? 0)
      if (sp >= 0 && sp < speakers) {
        heard[sp] += countWords(String(msg.text || ''))
      }

      let i = reported < 0 ? 0 : reported
      while (i < turns.length - 1) {
        const next = turns[i + 1]
        if (heard[next.speaker] <= before[i + 1][next.speaker]) {
          break
        }
        i++
      }
      if (i > reported) {
        reported = i
        s.onProgress(i, turns.length)
      }
    }

    ws.on('message', (raw) => {
      if (done) {
        return
      }

      let msg: any
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return finish(new Error('gradium_tts_invalid_message'))
      }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        return finish(new Error('gradium_tts_invalid_message'))
      }

      switch (msg.type) {
        case 'ready':
          // send every line of the script, then tell the server the script is complete
          for (const t of turns) {
            ws.send(JSON.stringify({ type: 'text', text: t.text, speaker_id: t.speaker }))
          }
          ws.send(JSON.stringify({ type: 'end_of_stream' }))
          break

        case 'audio':
          if (typeof msg.audio !== 'string') {
            console.warn('[gradium] skipping an audio frame without audio')
            break
          }
          audio.push(Buffer.from(msg.audio, 'base64'))
          break

        case 'text':
          trackProgress(msg)
          break

        case 'error': {
          const message = String(msg.message || 'unknown').split('\n')[0]
          if (/no worker|concurrency limit/i.test(message)) {
            finish(new GradiumBusyError(message))
          } else {
            finish(new Error(`gradium_tts_error: ${message}`))
          }
          break
        }

        case 'end_of_stream':
          finish()
          break
      }
    })
  })
}

// Voices a whole multi-speaker script in one session and returns 48 kHz mono 16-bit PCM, retrying
// with a growing delay while the server is busy. Checks the input before connecting.
export async function requestGradiumDuplex(
  turns: GradiumTurn[],
  settings: GradiumTtsSettings,
  connect: GradiumSocketFactory = defaultSocket,
): Promise<Uint8Array> {
  if (!(settings.apiKey || '').trim()) throw new Error('gradium_api_key_missing')
  if (turns.length === 0) throw new Error('gradium_segments_missing')
  const voices = settings.voices
  voices.forEach((v, i) => { if (!(v || '').trim()) throw new Error(`gradium_voice_${i}_missing`) })
  for (const t of turns) {
    if (!Number.isInteger(t.speaker) || t.speaker < 0 || t.speaker >= voices.length) {
      throw new Error(`gradium_speaker_out_of_range_${t.speaker}`)
    }
    if (!t.text.trim()) throw new Error('gradium_text_missing')
  }

  // settings are checked when each attempt builds its setup message, before connecting
  const { retries, retryDelayMs: delay } = settings
  for (let attempt = 0; ; attempt++) {
    try {
      return await session(turns, settings, connect)
    } catch (e) {
      // busy: no free worker, or every session the plan allows is in use; the guide says to wait and retry
      if (!(e instanceof GradiumBusyError) || attempt >= retries) {
        throw e instanceof GradiumBusyError ? new Error(`gradium_tts_busy: ${e.message}`) : e
      }
      await new Promise((r) => setTimeout(r, delay * (attempt + 1)))
    }
  }
}
