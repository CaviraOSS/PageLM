import { describe, expect, it, vi } from 'vitest'
import { config, envNumber } from '../../config/env'
import { speakerIndex, tts } from './index'
import {
  buildGradiumSetup,
  gradiumTtsUrl,
  pcmToWav,
  requestGradiumDuplex,
  toGradiumText,
  type GradiumSocket,
} from './gradium'

type Reply = (sent: any, server: FakeSocket) => void

class FakeSocket implements GradiumSocket {
  sent: any[] = []
  headers: Record<string, string> = {}
  url = ''
  closed = false
  private h: Record<string, (...a: any[]) => void> = {}
  constructor(private reply: Reply) {
    setTimeout(() => this.h.open?.(), 0)
  }
  on(event: string, cb: (...a: any[]) => void) { this.h[event] = cb; return this }
  emit(event: string, ...a: any[]) { setTimeout(() => this.h[event]?.(...a), 0) }
  send(data: string) {
    const m = JSON.parse(data)
    this.sent.push(m)
    this.reply(m, this)
  }
  push(m: object) { setTimeout(() => !this.closed && this.h.message?.(Buffer.from(JSON.stringify(m))), 0) }
  close() { this.closed = true }
}

function factory(reply: Reply) {
  const sockets: FakeSocket[] = []
  const connect = vi.fn((url: string, headers: Record<string, string>) => {
    const s = new FakeSocket(reply)
    s.url = url
    s.headers = headers
    sockets.push(s)
    return s
  })
  return { connect, sockets }
}

const pcmA = Buffer.from([1, 0, 2, 0])
const pcmB = Buffer.from([3, 0, 4, 0])

const happy: Reply = (m, s) => {
  if (m.type === 'setup') s.push({ type: 'ready', sample_rate: 48000, text_stream_names: ['speaker_0', 'speaker_1'] })
  if (m.type === 'end_of_stream') {
    s.push({ type: 'text', text: 'Hi', stream_id: 0, start_s: 0, stop_s: 0.2 })
    s.push({ type: 'audio', audio: pcmA.toString('base64') })
    s.push({ type: 'text', text: 'Hello', stream_id: 1, start_s: 0.5, stop_s: 0.8 })
    s.push({ type: 'audio', audio: pcmB.toString('base64') })
    s.push({ type: 'end_of_stream' })
  }
}

const settings = {
  apiKey: 'k',
  voices: ['va', 'vb'],
  url: 'wss://api.example.test/api/speech/tts',
  paddingBonus: -0.75,
  timeoutMs: 10_000,
  retries: 5,
  retryDelayMs: 1,
}

describe('Gradium full-duplex TTS', () => {
  it('voices the whole script in one session with speaker ids', async () => {
    const { connect, sockets } = factory(happy)
    const progress: number[] = []
    const pcm = await requestGradiumDuplex(
      [{ speaker: 0, text: 'Hi.' }, { speaker: 1, text: 'Hello.' }],
      { ...settings, onProgress: (i) => progress.push(i) },
      connect,
    )

    expect(connect).toHaveBeenCalledOnce()
    const ws = sockets[0]
    expect(ws.url).toBe('wss://api.example.test/api/speech/tts')
    expect(ws.headers).toEqual({ 'x-api-key': 'k' })
    expect(ws.sent).toEqual([
      {
        type: 'setup',
        model_name: 'full-duplex-tts',
        voice_id: 'va',
        additional_voice_ids: ['vb'],
        output_format: 'pcm',
        json_config: { padding_bonus: -0.75 },
      },
      { type: 'text', text: 'Hi.', speaker_id: 0 },
      { type: 'text', text: 'Hello.', speaker_id: 1 },
      { type: 'end_of_stream' },
    ])
    expect(Buffer.from(pcm)).toEqual(Buffer.concat([pcmA, pcmB]))
    expect(progress).toEqual([0, 1, 2])
    expect(ws.closed).toBe(true)
  })

  it('retries when no worker is available', async () => {
    let calls = 0
    const { connect } = factory((m, s) => {
      if (m.type === 'setup' && calls++ === 0) return s.push({ type: 'error', message: 'No worker currently available. Please try again.' })
      happy(m, s)
    })
    const pcm = await requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)
    expect(connect).toHaveBeenCalledTimes(2)
    expect(pcm.length).toBe(8)
  })

  it('retries when every session of the plan is in use', async () => {
    let calls = 0
    const { connect } = factory((m, s) => {
      if (m.type === 'setup' && calls++ === 0) return s.push({ type: 'error', message: 'Concurrency limit exceeded', code: 1008 })
      happy(m, s)
    })
    const pcm = await requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)
    expect(connect).toHaveBeenCalledTimes(2)
    expect(pcm.length).toBe(8)
  })

  it('fails on server errors without retrying', async () => {
    const { connect } = factory((m, s) => {
      if (m.type === 'setup') s.push({ type: 'error', message: 'Message validation error\ndetails', code: 1002 })
    })
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect))
      .rejects.toThrow('gradium_tts_error: Message validation error')
    expect(connect).toHaveBeenCalledOnce()
  })

  it('validates input before connecting', async () => {
    const { connect } = factory(happy)
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'x' }], { ...settings, apiKey: '' }, connect)).rejects.toThrow('gradium_api_key_missing')
    await expect(requestGradiumDuplex([{ speaker: 2, text: 'x' }], settings, connect)).rejects.toThrow('gradium_speaker_out_of_range_2')
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'x' }], { ...settings, voices: ['va', ''] }, connect)).rejects.toThrow('gradium_voice_1_missing')
    await expect(requestGradiumDuplex([], settings, connect)).rejects.toThrow('gradium_segments_missing')
    expect(connect).not.toHaveBeenCalled()
  })

  it('passes optional session settings in json_config', () => {
    expect(buildGradiumSetup({ ...settings, paddingBonus: 0, turnGap: 4, rewriteRules: 'fr' }).json_config)
      .toEqual({ padding_bonus: 0, turn_gap: 4, rewrite_rules: 'fr' })
  })

  it('turns markdown into text the model speaks well', () => {
    expect(toGradiumText('## Intro\n- So the **blue** folder: it said "hi" to *me*, see [docs](http://x).'))
      .toBe('Intro So the **blue** folder, it said hi to me, see docs.')
    expect(toGradiumText('[amused] six hours,[[oh wow]] really.')).toBe('[amused] six hours,[[oh wow]] really.')
  })

  it('replaces every semicolon and colon, except a colon between digits', () => {
    expect(toGradiumText('First;next. Note:this. We meet at 10:30, ratio 3:1.'))
      .toBe('First, next. Note, this. We meet at 10:30, ratio 3:1.')
  })

  it('wraps PCM in a 48 kHz mono WAV header', () => {
    const wav = pcmToWav(new Uint8Array([1, 2, 3, 4]))
    const v = new DataView(wav.buffer)
    expect(Buffer.from(wav.slice(0, 4)).toString()).toBe('RIFF')
    expect(v.getUint32(4, true)).toBe(40)
    expect(v.getUint32(24, true)).toBe(48000)
    expect(v.getUint32(40, true)).toBe(4)
    expect(Array.from(wav.slice(44))).toEqual([1, 2, 3, 4])
  })

  it('keeps break tags intact', () => {
    expect(toGradiumText('<break time="1.5s"/> I said "no".')).toBe('<break time="1.5s"/> I said no.')
  })

  it('does not let backchannels jump progress ahead', async () => {
    const { connect } = factory((m, s) => {
      if (m.type === 'setup') s.push({ type: 'ready' })
      if (m.type === 'end_of_stream') {
        s.push({ type: 'text', text: 'it took six hours,', stream_id: 0 })
        s.push({ type: 'text', text: 'oh wow', stream_id: 1 }) // backchannel during speaker 0's line
        s.push({ type: 'text', text: 'and failed.', stream_id: 0 })
        s.push({ type: 'audio', audio: pcmA.toString('base64') })
        s.push({ type: 'end_of_stream' })
      }
    })
    const progress: number[] = []
    await requestGradiumDuplex(
      [
        { speaker: 0, text: 'It took six hours,[[oh wow]] and failed.' },
        { speaker: 1, text: 'Really? Why?' },
        { speaker: 0, text: 'Nobody knows.' },
      ],
      { ...settings, onProgress: (i) => progress.push(i) },
      connect,
    )
    // speaker 1's backchannel must not mark turn 1 as started
    expect(progress).toEqual([0, 3])
  })

  it('fails on a message that is valid JSON but not an object', async () => {
    for (const raw of ['null', '[]']) {
      const { connect } = factory((m, s) => {
        if (m.type === 'setup') s.emit('message', Buffer.from(raw))
      })
      await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)).rejects.toThrow('gradium_tts_invalid_message')
    }
  })

  it('does not count a lone dash as a spoken word', async () => {
    const { connect } = factory((m, s) => {
      if (m.type === 'setup') s.push({ type: 'ready' })
      if (m.type === 'end_of_stream') {
        s.push({ type: 'text', text: 'Well', stream_id: 0 })
        s.push({ type: 'text', text: 'honestly,', stream_id: 0 })
        s.push({ type: 'text', text: 'yes.', stream_id: 0 })
        s.push({ type: 'text', text: 'Next', stream_id: 0 })
        s.push({ type: 'audio', audio: pcmA.toString('base64') })
        s.push({ type: 'end_of_stream' })
      }
    })
    const progress: number[] = []
    await requestGradiumDuplex(
      [{ speaker: 0, text: 'Well \u2014 honestly, yes.' }, { speaker: 0, text: 'Next one.' }],
      { ...settings, onProgress: (i) => progress.push(i) },
      connect,
    )
    // the first word of the second line starts turn 1
    expect(progress).toEqual([0, 1, 2])
  })

  it('fails without reporting completion when the session ends with no audio', async () => {
    const { connect } = factory((m, s) => {
      if (m.type === 'setup') s.push({ type: 'ready' })
      if (m.type === 'end_of_stream') s.push({ type: 'end_of_stream' })
    })
    const progress: number[] = []
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], { ...settings, onProgress: (i) => progress.push(i) }, connect))
      .rejects.toThrow('gradium_tts_empty_audio')
    expect(progress).toEqual([])
  })

  it('fails when the socket reports an error', async () => {
    const { connect } = factory((m, s) => {
      if (m.type === 'setup') s.emit('error', new Error('ECONNRESET'))
    })
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)).rejects.toThrow('gradium_tts_ws_error: ECONNRESET')
    expect(connect).toHaveBeenCalledOnce()
  })

  it('waits one, two, then three times the retry delay between busy attempts', async () => {
    vi.useFakeTimers()
    try {
      const started: number[] = []
      const { connect } = factory((m, s) => {
        if (m.type === 'setup') {
          started.push(Date.now())
          if (started.length <= 3) return s.push({ type: 'error', message: 'No worker currently available.' })
        }
        happy(m, s)
      })
      const pcm = requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], { ...settings, retryDelayMs: 1000 }, connect)
      await vi.runAllTimersAsync()
      await expect(pcm).resolves.toHaveLength(8)

      // each gap is the backoff plus the fake socket's few 1 ms hops
      const gaps = started.slice(1).map((t, i) => t - started[i])
      expect(gaps).toHaveLength(3)
      gaps.forEach((gap, i) => {
        expect(gap).toBeGreaterThanOrEqual(1000 * (i + 1))
        expect(gap).toBeLessThan(1000 * (i + 1) + 10)
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('warns about and skips audio frames without audio', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { connect } = factory((m, s) => {
        if (m.type === 'setup') s.push({ type: 'ready' })
        if (m.type === 'end_of_stream') {
          s.push({ type: 'audio' })
          s.push({ type: 'audio', audio: 42 })
          s.push({ type: 'audio', audio: pcmA.toString('base64') })
          s.push({ type: 'end_of_stream' })
        }
      })
      const pcm = await requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)
      expect(Buffer.from(pcm)).toEqual(pcmA)
      expect(warn).toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('reads number settings strictly, using the default only when unset or empty', () => {
    const name = 'GRADIUM_TEST_NUMBER'
    const read = (v: string | undefined) => {
      if (v === undefined) delete process.env[name]
      else process.env[name] = v
      return envNumber(name, 7)
    }
    try {
      expect(read(undefined)).toBe(7)
      expect(read('')).toBe(7)
      expect(read('5')).toBe(5)
      expect(read('-0.75')).toBe(-0.75)
      for (const bad of [' ', ' 5', '5 ', 'abc', '0x10', '1e3']) expect(read(bad)).toBeNaN()
      delete process.env[name]
      expect(envNumber(name)).toBeUndefined()
    } finally {
      delete process.env[name]
    }
  })

  it('rejects invalid numeric settings before connecting', async () => {
    const { connect } = factory(happy)
    const t = [{ speaker: 0, text: 'Hi.' }]
    await expect(requestGradiumDuplex(t, { ...settings, paddingBonus: NaN }, connect)).rejects.toThrow('gradium_padding_bonus_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, paddingBonus: -2.5 }, connect)).rejects.toThrow('gradium_padding_bonus_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, rewriteRules: 'english' }, connect)).rejects.toThrow('gradium_rewrite_rules_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, turnGap: 2.5 }, connect)).rejects.toThrow('gradium_turn_gap_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, turnGap: 300 }, connect)).rejects.toThrow('gradium_turn_gap_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, timeoutMs: NaN }, connect)).rejects.toThrow('gradium_timeout_invalid')
    await expect(requestGradiumDuplex(t, { ...settings, retries: -1 }, connect)).rejects.toThrow('gradium_retries_invalid')
    expect(connect).not.toHaveBeenCalled()
  })

  it('fails when the socket closes before end_of_stream', async () => {
    const { connect } = factory((m, s) => { if (m.type === 'setup') s.emit('close', 1006, '') })
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], settings, connect)).rejects.toThrow('gradium_tts_closed_early_1006')
  })

  it('ignores the close that follows end_of_stream and later frames', async () => {
    const progress: number[] = []
    const { connect } = factory((m, s) => {
      happy(m, s)
      if (m.type === 'end_of_stream') { s.emit('close', 1000, ''); s.emit('message', Buffer.from(JSON.stringify({ type: 'text', text: 'late', stream_id: 0 }))) }
    })
    const pcm = await requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }, { speaker: 1, text: 'Hello.' }], { ...settings, onProgress: (i) => progress.push(i) }, connect)
    expect(pcm.length).toBe(8)
    await new Promise((r) => setTimeout(r, 5))
    expect(progress[progress.length - 1]).toBe(2)
  })

  it('times out a stalled session', async () => {
    const { connect } = factory(() => {})
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], { ...settings, timeoutMs: 20 }, connect)).rejects.toThrow('gradium_tts_timeout')
  })

  it('gives up after the retry budget when the service stays busy', async () => {
    const { connect } = factory((m, s) => { if (m.type === 'setup') s.push({ type: 'error', message: 'No worker currently available.' }) })
    await expect(requestGradiumDuplex([{ speaker: 0, text: 'Hi.' }], { ...settings, retries: 2 }, connect)).rejects.toThrow('gradium_tts_busy')
    expect(connect).toHaveBeenCalledTimes(3)
  })

  it('maps podcast hosts A and B to speakers and leaves anything else unset', () => {
    expect([speakerIndex('A'), speakerIndex(' b ')]).toEqual([0, 1])
    expect(speakerIndex('C')).toBeUndefined()
    expect(speakerIndex(undefined)).toBeUndefined()
    // values an LLM's JSON could hold: neither throws nor counts as a host
    expect(speakerIndex({ toString: 'A' })).toBeUndefined()
    expect(speakerIndex(['A'])).toBeUndefined()
  })

  it('refuses a segment without a known host before connecting', async () => {
    const saved = { ...config }
    Object.assign(config, { tts_provider: 'gradium', gradium_api_key: 'k', gradium_voice_a: 'va', gradium_voice_b: 'vb', gradium_host: 'api.example.test' })
    try {
      await expect(tts([{ text: 'Hi.', speaker: 0 }, { text: 'Hello.' }], '/nonexistent', 'x'))
        .rejects.toThrow('gradium_speaker_missing: segment 2 needs spk "A" or "B"')
    } finally {
      Object.assign(config, saved)
    }
  })

  it('builds the WebSocket URL from a bare API host', () => {
    expect(gradiumTtsUrl('api.gradium.ai')).toBe('wss://api.gradium.ai/api/speech/tts')
    expect(gradiumTtsUrl('localhost:8080')).toBe('wss://localhost:8080/api/speech/tts')
    for (const bad of ['', 'wss://api.gradium.ai', 'api.gradium.ai/api', 'https://api.gradium.ai']) {
      expect(() => gradiumTtsUrl(bad)).toThrow('gradium_host_invalid')
    }
  })
})
