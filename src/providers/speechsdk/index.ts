import { z } from 'zod';

type segment = { spk: 'A' | 'B'; md: string };
const model_id = z.string().regex(/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]{1,100}$/);

export const sdk_audio = async (segments: segment[], request: typeof fetch = fetch) => {
  if (process.env.SPEECHBASE_API_KEY) throw new Error('speechbase gateway unsupported');
  const configured = model_id.parse(process.env.SPEECH_SDK_MODEL || 'openai/gpt-4o-mini-tts');
  const [provider, name] = configured.split('/');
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
  const voice_a = process.env.SPEECH_SDK_VOICE_A || 'alloy', voice_b = process.env.SPEECH_SDK_VOICE_B || 'echo';
  if (![voice_a, voice_b].every(voice => /^[a-zA-Z0-9_-]{1,100}$/.test(voice))) throw new Error('invalid voice');
  const { generateConversation } = await import('@speech-sdk/core');
  const result = await generateConversation({ model: factory({ fetch: bounded })(name), turns: segments.map(segment => ({ text: segment.md, voice: segment.spk === 'A' ? voice_a : voice_b })), output: { format: 'mp3' }, maxConcurrency: 2, maxRetries: 0, abortSignal: AbortSignal.timeout(120000) });
  const audio = result.audio.uint8Array;
  if (!audio.length || audio.length > 16 * 1024 * 1024) throw new Error('invalid audio');
  return Buffer.from(audio);
};
