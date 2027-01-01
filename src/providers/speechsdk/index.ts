import { z } from 'zod';
import { clean_podcast_turn, podcast_tag_dialect_for } from '../../modules/audio/podcast_tags.ts';

type segment = { spk: 'A' | 'B'; md: string };
const model_id = z.string().regex(/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]{1,100}$/);

export const sdk_audio = async (segments: segment[], request: typeof fetch = fetch, options: { model?: string; voiceA?: string; voiceB?: string } = {}) => {
  const configured = model_id.parse(options.model || process.env.SPEECH_SDK_MODEL || 'openai/gpt-4o-mini-tts');
  const [provider, name] = configured.split('/');
  const voice_a = options.voiceA || process.env.SPEECH_SDK_VOICE_A || 'alloy', voice_b = options.voiceB || process.env.SPEECH_SDK_VOICE_B || 'echo';
  if (![voice_a, voice_b].every(voice => /^[a-zA-Z0-9_-]{1,100}$/.test(voice))) throw new Error('invalid voice');
  const dialect = podcast_tag_dialect_for('speechsdk', configured);
  const turns = segments.map(segment => ({ text: clean_podcast_turn(segment.md, dialect), voice: segment.spk === 'A' ? voice_a : voice_b }));
  if (turns.some(turn => !turn.text)) throw new Error('invalid speech text');
  if (process.env.SPEECHBASE_API_KEY) {
    if (!/^[a-z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(configured)) throw new Error('invalid speechbase model');
    const response = await request('https://api.speechbase.ai/v1/audio/conversation', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
      headers: { authorization: `Bearer ${process.env.SPEECHBASE_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: configured, turns, gapMs: 300, volumeDbfs: -20, output: 'mp3' })
    });
    if (!response.ok || !response.body || !/^audio\/(mpeg|mp3)(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel().catch(() => {}); throw new Error('speechbase request failed');
    }
    const reader = response.body.getReader(), parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.length; if (size > 16 * 1024 * 1024) throw new Error('audio too large');
        parts.push(part.value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (!size) throw new Error('invalid audio');
    return Buffer.concat(parts);
  }
  const bounded: typeof fetch = async (url, options) => {
    const response = await request(url, { ...options, redirect: 'error' });
    if (!response.body) return response;
    let size = 0;
    const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) throw new Error('speech response too large');
      controller.enqueue(chunk);
    } }));
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  };
  const api = await import('@speech-sdk/core/providers');
  const factories = {
    cartesia: api.createCartesia, deepgram: api.createDeepgram, elevenlabs: api.createElevenLabs,
    'fal-ai': api.createFal, 'fish-audio': api.createFishAudio, google: api.createGoogle,
    hume: api.createHume, inworld: api.createInworld, minimax: api.createMiniMax,
    mistral: api.createMistral, murf: api.createMurf, openai: api.createOpenAI,
    resemble: api.createResemble, xai: api.createXai
  };
  const factory = factories[provider as keyof typeof factories];
  if (!factory) throw new Error('unsupported speech model');
  const { generateConversation } = await import('@speech-sdk/core');
  const result = await generateConversation({ model: factory({ fetch: bounded })(name), turns, output: { format: 'mp3' }, maxConcurrency: 2, maxRetries: 0, abortSignal: AbortSignal.timeout(120000) });
  const audio = result.audio.uint8Array;
  if (!audio.length || audio.length > 16 * 1024 * 1024) throw new Error('invalid audio');
  return Buffer.from(audio);
};
