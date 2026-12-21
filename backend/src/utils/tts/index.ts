import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { EdgeTTS } from 'node-edge-tts'
import { config } from '../../config/env'
import {
  DEFAULT_OPENROUTER_TTS_MODEL,
  DEFAULT_OPENROUTER_VOICE_A,
  DEFAULT_OPENROUTER_VOICE_B,
  requestOpenRouterTts,
} from './openrouter'
import { requestVoxCpm } from './voxcpm'
import {
  gradiumTtsUrl,
  pcmToWav,
  requestGradiumDuplex,
  toGradiumText,
} from './gradium'

// speaker: 0 for the first host (A), 1 for the second (B); unset when the script names neither.
// For full-duplex models, which voice every host in one session and take the speaker of each
// line from it rather than from turns alternating.
export type TSeg = { text: string; voice?: string; speaker?: number }
// podcast scripts name their hosts "A" and "B"
export function speakerIndex(spk: unknown): number | undefined {
  if (typeof spk !== 'string') return undefined
  const k = spk.trim().toUpperCase()
  if (k === 'A') return 0
  if (k === 'B') return 1
  return undefined
}

export type TSay = (segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) => Promise<string>

// @speech-sdk/core is ESM-only and this backend compiles to CJS, so the import() must survive tsc transpilation
const dynImport = new Function('s', 'return import(s)') as (s: string) => Promise<any>

let sdkLoad: Promise<{ generateConversation: any; factories: Record<string, any> }> | null = null

function sdk() {
  if (!sdkLoad) {
    sdkLoad = Promise.all([dynImport('@speech-sdk/core'), dynImport('@speech-sdk/core/providers')]).then(([core, prov]) => ({
      generateConversation: core.generateConversation,
      factories: {
        cartesia: prov.createCartesia,
        deepgram: prov.createDeepgram,
        elevenlabs: prov.createElevenLabs,
        'fal-ai': prov.createFal,
        'fish-audio': prov.createFishAudio,
        google: prov.createGoogle,
        hume: prov.createHume,
        inworld: prov.createInworld,
        minimax: prov.createMiniMax,
        mistral: prov.createMistral,
        murf: prov.createMurf,
        openai: prov.createOpenAI,
        resemble: prov.createResemble,
        xai: prov.createXai
      }
    }))
  }
  return sdkLoad
}

function ff(dir: string, parts: string[], out: string, emit?: (m: any) => void) {
  return new Promise<string>((res, rej) => {
    const list = path.join(dir, 'list.txt')
    const listContent = parts.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n')
    fs.writeFileSync(list, listContent)
    
    const bin = config.ffmpeg || 'ffmpeg'
    
    const p = spawn(bin, ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:a', 'libmp3lame', '-b:a', '192k', out], { stdio: 'pipe' })
    
    p.stderr.on('data', d => {
      const msg = String(d)
      emit && emit({ type: 'ffmpeg', data: msg })
    })
    
    p.on('close', c => {
      if (c === 0) {
        res(out)
      } else {
        rej(new Error('ffmpeg_failed'))
      }
    })
    
    p.on('error', err => {
      rej(err)
    })
  })
}

async function synth_voxcpm(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const apiKey = config.voxcpm_api_key
  if (!apiKey) throw new Error('voxcpm_api_key_missing')
  if (segs.length === 0) throw new Error('voxcpm_segments_missing')

  const model = config.voxcpm_model || 'VoxCPM2'
  const baseUrl = (config.voxcpm_base_url || 'https://api.modelbest.cn/v1').replace(/\/$/, '')
  const files: string[] = []

  for (let i = 0; i < segs.length; i++) {
    if (!segs[i].text.trim()) throw new Error(`voxcpm_segment_${i + 1}_text_missing`)
    const wav = await requestVoxCpm(segs[i].text, { apiKey, model, baseUrl })
    const f = path.join(dir, `${base}.${i}.wav`)
    await fs.promises.writeFile(f, wav)
    files.push(f)
    emit && emit({ type: 'audio_progress', i, len: segs.length })
  }

  const out = path.join(dir, `${base}.mp3`)
  return ff(dir, files, out, emit)
}

async function synth_edge(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const v0 = config.tts_voice_edge || 'en-US-AvaNeural'
  const v1 = config.tts_voice_alt_edge || 'en-US-AndrewNeural'
  
  const files: string[] = []

  async function convertSegmentWithRetry(seg: TSeg, voice: string, outputFile: string, segmentIndex: number, maxRetries = 3) {
    let lastError: any = null
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const tts = new EdgeTTS({
          voice: voice,
          lang: voice.split('-').slice(0, 2).join('-'),
          outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
          timeout: 15000
        })
        
        await tts.ttsPromise(seg.text, outputFile)
        
        const stats = fs.statSync(outputFile)
        if (stats.size === 0) {
          throw new Error('Generated file is empty')
        }
        
        return
        
      } catch (err: any) {
        lastError = err
        
        if (attempt < maxRetries) {
          const waitTime = Math.min(1000 * Math.pow(2, attempt - 1), 5000) // Exponential backoff: 1s, 2s, 4s (max 5s)
          await new Promise(resolve => setTimeout(resolve, waitTime))
        }
      }
    }
    
    throw new Error(`Failed to convert segment ${segmentIndex + 1} after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`)
  }

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    const v = s.voice || (i % 2 ? v1 : v0)
    const f = path.join(dir, `${base}.${i}.mp3`)
    
    await convertSegmentWithRetry(s, v, f, i)
    
    files.push(f)
    emit && emit({ type: 'audio_progress', i, len: segs.length })
  }

  const out = path.join(dir, `${base}.mp3`)
  const result = await ff(dir, files, out, emit)
  return result
}

async function synth_eleven(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const k = config.eleven_api_key || ''
  const v0 = config.eleven_voice_a || ''
  const v1 = config.eleven_voice_b || v0
  const files: string[] = []

  if (!k) throw new Error('eleven_api_key_missing')

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    const v = s.voice || (i % 2 ? v1 : v0)
    if (!v) throw new Error('eleven_voice_missing')
    const f = path.join(dir, `${base}.${i}.mp3`)

    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v}`, {
      method: 'POST',
      headers: { 'xi-api-key': k, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: s.text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.4, similarity_boost: 0.8 }
      })
    })
    if (!r.ok) throw new Error(`elevenlabs_http_${r.status}`)
    const b = new Uint8Array(await r.arrayBuffer())
    await fs.promises.writeFile(f, b)
    files.push(f)
    emit && emit({ type: 'audio_progress', i, len: segs.length })
  }

  const out = path.join(dir, `${base}.mp3`)
  return await ff(dir, files, out, emit)
}

async function synth_google(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const creds = config.google_creds || process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (!creds) throw new Error('google_creds_missing')

  const mod = await import('@google-cloud/text-to-speech')
  const TTS: any = (mod as any).default || mod
  const c = new TTS.TextToSpeechClient()
  const v0 = config.tts_voice_google || 'en-US-Neural2-F'
  const v1 = config.tts_voice_alt_google || 'en-US-Neural2-D'
  const files: string[] = []

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    const v = s.voice || (i % 2 ? v1 : v0)
    const [r] = await c.synthesizeSpeech({
      input: { text: s.text },
      voice: { languageCode: v.split('-').slice(0, 2).join('-'), name: v },
      audioConfig: { audioEncoding: 'MP3' }
    })
    const f = path.join(dir, `${base}.${i}.mp3`)
    await fs.promises.writeFile(f, r.audioContent as Buffer)
    files.push(f)
    emit && emit({ type: 'audio_progress', i, len: segs.length })
  }

  const out = path.join(dir, `${base}.mp3`)
  return await ff(dir, files, out, emit)
}

function sdk_model(m: string, factories: Record<string, any>) {
  // with SPEECHBASE_API_KEY set, the bare string routes every provider through the hosted gateway; otherwise call the provider directly with its own env key
  if (process.env.SPEECHBASE_API_KEY) return m
  const i = m.indexOf('/')
  const provider = i === -1 ? m : m.slice(0, i)
  const modelId = i === -1 ? '' : m.slice(i + 1)
  const factory = factories[provider]
  if (!factory) throw new Error(`speechsdk_unknown_provider_${provider}`)
  return factory()(modelId || undefined)
}

async function synth_speechsdk(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const { generateConversation, factories } = await sdk()
  const v0 = config.speech_sdk_voice_a || 'alloy'
  const v1 = config.speech_sdk_voice_b || 'echo'
  const model = sdk_model(config.speech_sdk_model || 'openai/gpt-4o-mini-tts', factories)
  const turns = segs.map((s, i) => ({ text: s.text, voice: s.voice || (i % 2 ? v1 : v0) }))

  // one call renders the whole dialogue: native multi-speaker models when the provider has one, otherwise per-turn synthesis stitched and loudness-normalized (-20 dBFS) by the SDK, so no ffmpeg pass is needed
  const r = await generateConversation({ model, turns, output: { format: 'mp3' } })

  const out = path.join(dir, `${base}.mp3`)
  await fs.promises.writeFile(out, r.audio.uint8Array)
  emit && emit({ type: 'audio_progress', i: segs.length - 1, len: segs.length })
  return out
}

async function synth_openrouter(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  const apiKey = config.openrouter || process.env.OPENROUTER_API_KEY || ''
  if (!apiKey) throw new Error('openrouter_api_key_missing')
  if (segs.length === 0) throw new Error('openrouter_segments_missing')

  const model = config.openrouter_tts_model || DEFAULT_OPENROUTER_TTS_MODEL
  const v0 = config.openrouter_tts_voice_a || DEFAULT_OPENROUTER_VOICE_A
  const v1 = config.openrouter_tts_voice_b || DEFAULT_OPENROUTER_VOICE_B
  const files: string[] = []

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    const v = s.voice || (i % 2 ? v1 : v0)
    const audio = await requestOpenRouterTts(s.text, { apiKey, model, voice: v })
    const f = path.join(dir, `${base}.${i}.mp3`)
    await fs.promises.writeFile(f, audio)
    files.push(f)
    emit && emit({ type: 'audio_progress', i, len: segs.length })
  }

  const out = path.join(dir, `${base}.mp3`)
  return ff(dir, files, out, emit)
}

async function synth_gradium(segs: TSeg[], dir: string, base: string, emit?: (m: any) => void) {
  // one session voices the whole conversation, so each host's voice is fixed for the session and must be chosen explicitly
  if (!config.gradium_voice_a) throw new Error('gradium_voice_a_missing: set GRADIUM_VOICE_A')
  if (!config.gradium_voice_b) throw new Error('gradium_voice_b_missing: set GRADIUM_VOICE_B')
  const url = gradiumTtsUrl(config.gradium_host)

  // both hosts are voiced together, so a line read by the wrong host would break the conversation
  const unknown = segs.findIndex((s) => s.speaker === undefined)
  if (unknown >= 0) throw new Error(`gradium_speaker_missing: segment ${unknown + 1} needs spk "A" or "B"`)

  const turns = segs
    .map((s) => ({ speaker: s.speaker!, text: toGradiumText(s.text) }))
    .filter((t) => t.text)

  const pcm = await requestGradiumDuplex(turns, {
    apiKey: config.gradium_api_key,
    voices: [config.gradium_voice_a, config.gradium_voice_b],
    url,
    paddingBonus: config.gradium_padding_bonus,
    timeoutMs: config.gradium_timeout_ms,
    retries: config.gradium_retries,
    retryDelayMs: config.gradium_retry_delay_ms,
    turnGap: config.gradium_turn_gap,
    rewriteRules: config.gradium_rewrite_rules || undefined,
    onProgress: (i, len) => emit && emit({ type: 'audio_progress', i: Math.min(i, len - 1), len }),
  })

  const wav = path.join(dir, `${base}.wav`)
  await fs.promises.writeFile(wav, pcmToWav(pcm))
  const out = path.join(dir, `${base}.mp3`)
  return ff(dir, [wav], out, emit)
}

export const tts: TSay = async (segs, dir, base, emit) => {
  const p = config.tts_provider || 'edge'

  if (p === 'edge') {
    return synth_edge(segs, dir, base, emit)
  } else if (p === 'eleven') {
    return synth_eleven(segs, dir, base, emit)
  } else if (p === 'google') {
    return synth_google(segs, dir, base, emit)
  } else if (p === 'gradium') {
    return synth_gradium(segs, dir, base, emit)
  } else if (p === 'openrouter') {
    return synth_openrouter(segs, dir, base, emit)
  } else if (p === 'speechsdk') {
    return synth_speechsdk(segs, dir, base, emit)
  } else if (p === 'voxcpm') {
    return synth_voxcpm(segs, dir, base, emit)
  } else {
    return synth_edge(segs, dir, base, emit)
  }
}
