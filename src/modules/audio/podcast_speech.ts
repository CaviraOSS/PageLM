import { audio_catalog } from './catalog.ts';
import { tts_settings } from './tts_settings.ts';
import { podcast_tag_dialect_for, podcast_expression_support, type TagDialect } from './podcast_tags.ts';
import { edge_voices_for_language, podcast_language_bcp47, speech_provider_defaults } from './podcast-presets.ts';

type Env = Record<string, string | undefined>;

export const speech_provider_ids = ['openai', 'openrouter', 'eleven', 'google', 'voxcpm', 'edge', 'speechsdk', 'gradium'] as const;
export type SpeechProviderId = typeof speech_provider_ids[number];

export class SpeechConfigError extends Error {}

const labels: Record<SpeechProviderId, string> = {
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  eleven: 'ElevenLabs',
  google: 'Google Cloud',
  voxcpm: 'VoxCPM',
  edge: 'Edge TTS',
  speechsdk: 'Speech SDK',
  gradium: 'Gradium',
};

export const speech_provider_label = (id: string) => labels[id as SpeechProviderId] || id;

export const normalize_speech_provider = (value: unknown): SpeechProviderId | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  const id = raw === 'elevenlabs' ? 'eleven' : raw;
  return (speech_provider_ids as readonly string[]).includes(id) ? id as SpeechProviderId : null;
};

export const speech_provider_needs_key = (id: SpeechProviderId) =>
  id === 'openai' || id === 'openrouter' || id === 'eleven' || id === 'voxcpm' || id === 'gradium';

export const speech_provider_key = (id: SpeechProviderId, env: Env = process.env) => {
  if (id === 'openai') return (env.OPENAI_API_KEY || '').trim();
  if (id === 'openrouter') return (env.OPENROUTER_API_KEY || '').trim();
  if (id === 'eleven') return (env.ELEVEN_API_KEY || env.ELEVENLABS_API_KEY || '').trim();
  if (id === 'voxcpm') return (env.VOXCPM_API_KEY || '').trim();
  if (id === 'gradium') return (env.GRADIUM_API_KEY || '').trim();
  return '';
};

const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const model_name: Partial<Record<SpeechProviderId, RegExp>> = {
  openai: /^[a-zA-Z0-9_.-]{1,100}$/,
  openrouter: /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.:-]{1,160}$/,
  eleven: /^eleven_[a-zA-Z0-9_-]{1,100}$/,
  google: /^[a-zA-Z0-9_.-]{1,100}$/,
  speechsdk: /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]{1,100}$/,
  gradium: /^[a-zA-Z0-9_.-]{1,100}$/,
};

const voice_name: Partial<Record<SpeechProviderId, RegExp>> = {
  openai: /^[a-zA-Z0-9_-]{1,100}$/,
  openrouter: /^[a-zA-Z0-9_./:-]{1,100}$/,
  eleven: /^[a-zA-Z0-9_-]{1,100}$/,
  gradium: /^[a-zA-Z0-9_-]{1,100}$/,
  speechsdk: /^[a-zA-Z0-9_-]{1,100}$/,
  edge: /^[a-zA-Z0-9-]{3,100}$/,
  google: /^[a-zA-Z0-9-]{3,100}$/,
};

export const valid_speech_model = (id: SpeechProviderId, model: string) => {
  if (!model) return true;
  const pattern = model_name[id];
  return pattern ? pattern.test(model) : false;
};

export const valid_speech_voice = (id: SpeechProviderId, voice: string) => {
  if (!voice) return true;
  const pattern = voice_name[id];
  return pattern ? pattern.test(voice) : false;
};

export function speech_env_model(id: SpeechProviderId, env: Env = process.env) {
  if (id === 'openai') return (env.OPENAI_TTS_MODEL || 'tts-1').trim();
  if (id === 'openrouter') return (env.OPENROUTER_TTS_MODEL || 'hexgrad/kokoro-82m').trim();
  if (id === 'eleven') return (env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2').trim();
  if (id === 'google') return (env.GOOGLE_TTS_MODEL || '').trim();
  if (id === 'speechsdk') return (env.SPEECH_SDK_MODEL || 'openai/gpt-4o-mini-tts').trim();
  if (id === 'gradium') return 'full-duplex-tts';
  return '';
}

export function speech_env_voice(id: SpeechProviderId, speaker: 'A' | 'B', env: Env = process.env, language?: string, model = '') {
  if (id === 'edge') {
    const languageVoices = edge_voices_for_language(language);
    const prefix = (language || 'en').split('-')[0].toLowerCase();
    const languageMatches = (voice?: string) => !!voice && voice.trim().toLowerCase().startsWith(prefix + '-');
    const configuredA = (env.TTS_VOICE_EDGE || '').trim();
    const configuredB = (env.TTS_VOICE_ALT_EDGE || '').trim();
    return speaker === 'A'
      ? (languageMatches(configuredA) ? configuredA : languageVoices[0]).trim()
      : (languageMatches(configuredB) ? configuredB : languageVoices[1]).trim();
  }
  if (id === 'google') {
    const fallback = /gemini[^/]*tts/i.test(model || env.GOOGLE_TTS_MODEL || '')
      ? (speaker === 'A' ? 'Kore' : 'Charon')
      : (speaker === 'A' ? 'en-US-Neural2-F' : 'en-US-Neural2-D');
    return speaker === 'A'
      ? (env.TTS_VOICE_GOOGLE || fallback).trim()
      : (env.TTS_VOICE_ALT_GOOGLE || fallback).trim();
  }
  if (id === 'openai') return speaker === 'A' ? 'alloy' : 'nova';
  if (id === 'openrouter') {
    return speaker === 'A'
      ? (env.OPENROUTER_TTS_VOICE_A || 'af_heart').trim()
      : (env.OPENROUTER_TTS_VOICE_B || 'am_adam').trim();
  }
  if (id === 'eleven') {
    return speaker === 'A'
      ? (env.ELEVEN_VOICE_A || '').trim()
      : (env.ELEVEN_VOICE_B || env.ELEVEN_VOICE_A || '').trim();
  }
  if (id === 'speechsdk') {
    return speaker === 'A'
      ? (env.SPEECH_SDK_VOICE_A || 'alloy').trim()
      : (env.SPEECH_SDK_VOICE_B || 'echo').trim();
  }
  if (id === 'gradium') {
    return speaker === 'A'
      ? (env.GRADIUM_VOICE_A || '').trim()
      : (env.GRADIUM_VOICE_B || '').trim();
  }
  return '';
}

export const speech_language_bcp47 = (language?: string) => podcast_language_bcp47(language);

export type SpeechSpeakerInput = { provider?: unknown; model?: unknown; voice?: unknown };
export type SpeechInput = {
  language?: unknown;
  hosts?: { A?: SpeechSpeakerInput; B?: SpeechSpeakerInput };
  speech?: { provider?: unknown; model?: unknown; voiceA?: unknown; voiceB?: unknown };
  expressionTags?: unknown;
};

export type ResolvedSpeaker = {
  provider: SpeechProviderId;
  model: string;
  voice: string;
  key: string;
  dialect: TagDialect;
  configured: boolean;
};

export type ResolvedSpeech = {
  provider: SpeechProviderId;
  model: string;
  language: string;
  expressions: boolean;
  speakers: { A: ResolvedSpeaker; B: ResolvedSpeaker };
  speech: { provider: SpeechProviderId; model: string; voiceA: string; voiceB: string; language: string };
};

export function resolve_speech_config(
  input: SpeechInput = {},
  env: Env = process.env,
  options: { requireConfigured?: boolean } = {},
): ResolvedSpeech {
  const languageRaw = clean(input.language) || 'en';
  if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(languageRaw)) throw new SpeechConfigError('invalid language');
  const language = languageRaw;

  const requestedProvider = clean(input.speech?.provider);
  const baseProvider = requestedProvider
    ? normalize_speech_provider(requestedProvider)
    : normalize_speech_provider(env.TTS_PROVIDER) || 'edge';
  if (!baseProvider) throw new SpeechConfigError('unsupported speech provider');

  const baseModel = clean(input.speech?.model) || speech_env_model(baseProvider, env);
  if (!valid_speech_model(baseProvider, baseModel)) throw new SpeechConfigError('invalid speech model');

  const requestedVoiceA = clean(input.speech?.voiceA);
  const requestedVoiceB = clean(input.speech?.voiceB);

  const expressions = input.expressionTags !== false;

  const speaker = (spk: 'A' | 'B'): ResolvedSpeaker => {
    const host = input.hosts?.[spk];
    const hostProviderRaw = clean(host?.provider);
    const provider = hostProviderRaw ? normalize_speech_provider(hostProviderRaw) : baseProvider;
    if (!provider) throw new SpeechConfigError('unsupported speech provider');
    const sameBase = provider === baseProvider;
    const model = clean(host?.model) || (sameBase ? baseModel : speech_env_model(provider, env));
    if (!valid_speech_model(provider, model)) throw new SpeechConfigError('invalid speech model');
    const explicit = sameBase ? (spk === 'A' ? requestedVoiceA : requestedVoiceB) : '';
    const voice = clean(host?.voice) || explicit || speech_env_voice(provider, spk, env, language, model);
    if (!valid_speech_voice(provider, voice)) throw new SpeechConfigError('invalid voice');
    const key = speech_provider_key(provider, env);
    const configured = !speech_provider_needs_key(provider) || !!key;
    if (options.requireConfigured && !configured) throw new SpeechConfigError('speech provider not configured');
    if (options.requireConfigured && (provider === 'eleven' || provider === 'gradium') && !voice) {
      throw new SpeechConfigError('speech provider voices are not configured');
    }
    return { provider, model, voice, key, dialect: podcast_tag_dialect_for(provider, model), configured };
  };

  const speakerA = speaker('A');
  const speakerB = speaker('B');
  const nativeOnly = (id: SpeechProviderId) => id === 'gradium' || id === 'speechsdk';
  if (speakerA.provider !== speakerB.provider) {
    if (nativeOnly(speakerA.provider) || nativeOnly(speakerB.provider)) {
      throw new SpeechConfigError('speakers must use the same speech provider for full-duplex synthesis');
    }
  } else if (nativeOnly(speakerA.provider) && speakerA.model !== speakerB.model) {
    throw new SpeechConfigError('speakers must use the same model for full-duplex synthesis');
  }

  return {
    provider: baseProvider,
    model: baseModel,
    language,
    expressions,
    speakers: { A: speakerA, B: speakerB },
    speech: {
      provider: baseProvider,
      model: baseModel,
      voiceA: speakerA.voice,
      voiceB: speakerB.voice,
      language,
    },
  };
}

export const effective_speaker_dialect = (resolved: ResolvedSpeech, speaker: 'A' | 'B'): TagDialect =>
  resolved.expressions ? resolved.speakers[speaker].dialect : 'plain';

export type SpeechCatalogProvider = {
  id: SpeechProviderId;
  label: string;
  configured: boolean;
  active: boolean;
  model: string;
  voiceA: string;
  voiceB: string;
  dialect: TagDialect;
  expressions: ReturnType<typeof podcast_expression_support>;
  models: { id: string; name: string; source: 'configured' | 'provider' | 'suggested' }[];
  voices: { id: string; name: string; source: 'configured' | 'provider' | 'suggested' }[];
};

export async function speech_catalog(
  env: Env = process.env,
  options: { discover?: boolean; signal?: AbortSignal } = {},
): Promise<{ active: SpeechProviderId; providers: SpeechCatalogProvider[] }> {
  const settings = tts_settings(env);
  const active = (normalize_speech_provider(settings.active) || 'edge') as SpeechProviderId;
  const providers: SpeechCatalogProvider[] = [];
  for (const item of settings.providers) {
    const id = item.id as SpeechProviderId;
    if (!(speech_provider_ids as readonly string[]).includes(id)) continue;
    const values = item.values;
    const model = speech_env_model(id, env);
    const voiceA = speech_env_voice(id, 'A', env, 'en', model);
    const voiceB = speech_env_voice(id, 'B', env, 'en', model);
    const configuredIds = (values: Record<string, string | null>, keys: string[]) =>
      keys.map(key => clean(values[key])).filter(Boolean);

    const models = new Map<string, 'configured' | 'provider' | 'suggested'>();
    const voices = new Map<string, 'configured' | 'provider' | 'suggested'>();
    const add = (map: Map<string, 'configured' | 'provider' | 'suggested'>, value: string, source: 'configured' | 'provider' | 'suggested') => {
      if (!value || map.has(value)) return;
      map.set(value, source);
    };

    if (id === 'eleven') {
      add(models, clean(values.ELEVEN_TTS_MODEL), 'configured');
      configuredIds(values, ['ELEVEN_VOICE_A', 'ELEVEN_VOICE_B']).forEach(voice => add(voices, voice, 'configured'));
      add(models, 'eleven_multilingual_v2', 'suggested');
    } else if (id === 'gradium') {
      add(models, 'full-duplex-tts', 'configured');
      configuredIds(values, ['GRADIUM_VOICE_A', 'GRADIUM_VOICE_B']).forEach(voice => add(voices, voice, 'configured'));
    } else if (id === 'edge') {
      add(voices, clean(values.TTS_VOICE_EDGE), 'configured');
      add(voices, clean(values.TTS_VOICE_ALT_EDGE), 'configured');
    } else if (id === 'openrouter') {
      add(models, clean(values.OPENROUTER_TTS_MODEL), 'configured');
      configuredIds(values, ['OPENROUTER_TTS_VOICE_A', 'OPENROUTER_TTS_VOICE_B']).forEach(voice => add(voices, voice, 'configured'));
    } else if (id === 'google') {
      add(models, clean(values.GOOGLE_TTS_MODEL), 'configured');
      add(voices, clean(values.TTS_VOICE_GOOGLE), 'configured');
      add(voices, clean(values.TTS_VOICE_ALT_GOOGLE), 'configured');
    } else if (id === 'speechsdk') {
      add(voices, clean(values.SPEECH_SDK_VOICE_A), 'configured');
      add(voices, clean(values.SPEECH_SDK_VOICE_B), 'configured');
      add(models, clean(values.SPEECH_SDK_MODEL), 'configured');
    }
    for (const suggestion of speech_provider_defaults[id]?.models || []) add(models, suggestion, 'suggested');
    for (const suggestion of speech_provider_defaults[id]?.voices || []) add(voices, suggestion, 'suggested');
    if (id === 'edge') {
      for (const language of ['en', 'es', 'fr', 'de', 'hi', 'pt', 'it', 'ja', 'ko', 'zh', 'ar', 'ru']) {
        for (const voice of edge_voices_for_language(language)) add(voices, voice, 'suggested');
      }
    }
    if (id === 'google') {
      ['Kore', 'Charon', 'Fenrir', 'Aoede'].forEach(voice => add(voices, voice, 'suggested'));
    }

    if (options.discover && item.configured && (id === 'eleven' || id === 'gradium')) {
      try {
        const catalog = await audio_catalog(id === 'eleven' ? 'elevenlabs' : 'gradium', env, {
          voices: true,
          ...(options.signal ? { signal: options.signal } : {}),
        });
        for (const entry of catalog.models) if (entry.mode === 'tts') add(models, entry.id, 'provider');
        for (const entry of catalog.voices) add(voices, entry.id, 'provider');
      } catch {
        // Live discovery is best-effort; configured and suggested values remain usable.
      }
    }

    const dialect = podcast_tag_dialect_for(id, model);
    providers.push({
      id,
      label: item.label,
      configured: item.configured,
      active: active === id,
      model,
      voiceA,
      voiceB,
      dialect,
      expressions: podcast_expression_support(dialect),
      models: [...models.entries()].map(([entryId, source]) => ({ id: entryId, name: entryId, source })),
      voices: [...voices.entries()].map(([entryId, source]) => ({ id: entryId, name: entryId, source })),
    });
  }
  return { active, providers };
}
