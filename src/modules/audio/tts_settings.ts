import { podcast_tag_dialect } from './podcast_tags.ts';
import { provider_branding } from '../llm/branding.ts';
import { update_env_file } from '../../modules/llm/setup.ts';

type tts_env = Record<string, string | undefined>;

type tts_field = {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  max?: number;
};

type tts_provider = {
  id: string;
  label: string;
  description: string;
  fields: tts_field[];
  needs: string[];
};

const providers: tts_provider[] = [
  {
    id: 'gradium', label: 'Gradium', description: 'Full-duplex podcasts and speech-to-text.',
    fields: [
      { key: 'GRADIUM_API_KEY', label: 'API key', secret: true, required: true, placeholder: 'Enter your Gradium API key' },
      { key: 'GRADIUM_VOICE_A', label: 'Voice A', required: true, placeholder: 'Speaker A voice ID' },
      { key: 'GRADIUM_VOICE_B', label: 'Voice B', required: true, placeholder: 'Speaker B voice ID' },
      { key: 'GRADIUM_HOST', label: 'Host', placeholder: 'api.gradium.ai', hint: 'Hostname only, without a protocol or path.' },
      { key: 'GRADIUM_PADDING_BONUS', label: 'Padding bonus', placeholder: '-0.75', hint: 'Number from -2 to 5.' },
      { key: 'GRADIUM_TURN_GAP', label: 'Turn gap (ms)', placeholder: 'Optional', hint: 'Whole number from 0 to 250.' },
      { key: 'GRADIUM_REWRITE_RULES', label: 'Rewrite rules', placeholder: 'Optional', hint: 'en, fr, fr-be, fr-ch, de, es, pt, or none.' },
      { key: 'GRADIUM_TIMEOUT_MS', label: 'Timeout (ms)', placeholder: '600000' },
      { key: 'GRADIUM_RETRIES', label: 'Busy retries', placeholder: '5', hint: 'Whole number from 0 to 20.' },
      { key: 'GRADIUM_RETRY_DELAY_MS', label: 'Retry delay (ms)', placeholder: '5000' }
    ],
    needs: ['GRADIUM_API_KEY', 'GRADIUM_VOICE_A', 'GRADIUM_VOICE_B']
  },
  {
    id: 'edge', label: 'Edge TTS', description: 'Free online Edge voices with no key required.',
    fields: [
      { key: 'TTS_VOICE_EDGE', label: 'Voice A', placeholder: 'en-US-AvaNeural' },
      { key: 'TTS_VOICE_ALT_EDGE', label: 'Voice B', placeholder: 'en-US-AndrewNeural' }
    ],
    needs: []
  },
  {
    id: 'openai', label: 'OpenAI', description: 'OpenAI text-to-speech with alloy and nova voices.',
    fields: [{ key: 'OPENAI_API_KEY', label: 'API key', secret: true, required: true, placeholder: 'Enter your OpenAI API key' }],
    needs: ['OPENAI_API_KEY']
  },
  {
    id: 'openrouter', label: 'OpenRouter', description: 'Speech models served through OpenRouter.',
    fields: [
      { key: 'OPENROUTER_API_KEY', label: 'API key', secret: true, required: true, placeholder: 'Enter your OpenRouter API key' },
      { key: 'OPENROUTER_TTS_MODEL', label: 'TTS model', placeholder: 'hexgrad/kokoro-82m' },
      { key: 'OPENROUTER_TTS_VOICE_A', label: 'Voice A', placeholder: 'af_heart' },
      { key: 'OPENROUTER_TTS_VOICE_B', label: 'Voice B', placeholder: 'am_adam' }
    ],
    needs: ['OPENROUTER_API_KEY']
  },
  {
    id: 'eleven', label: 'ElevenLabs', description: 'ElevenLabs podcast voices and Scribe transcription.',
    fields: [
      { key: 'ELEVEN_API_KEY', label: 'API key', secret: true, required: true, placeholder: 'Enter your ElevenLabs API key' },
      { key: 'ELEVEN_TTS_MODEL', label: 'Podcast model', placeholder: 'eleven_multilingual_v2' },
      { key: 'ELEVEN_STT_MODEL', label: 'Transcription model', placeholder: 'scribe_v2' },
      { key: 'ELEVEN_VOICE_A', label: 'Voice A', required: true, placeholder: 'ElevenLabs voice ID' },
      { key: 'ELEVEN_VOICE_B', label: 'Voice B', placeholder: 'Optional second voice' }
    ],
    needs: ['ELEVEN_API_KEY', 'ELEVEN_VOICE_A']
  },
  {
    id: 'google', label: 'Google Cloud', description: 'Google Cloud Text-to-Speech with application default credentials.',
    fields: [
      { key: 'TTS_VOICE_GOOGLE', label: 'Voice A', placeholder: 'en-US-Neural2-F' },
      { key: 'TTS_VOICE_ALT_GOOGLE', label: 'Voice B', placeholder: 'en-US-Neural2-D' },
      { key: 'GOOGLE_TTS_MODEL', label: 'Podcast model', placeholder: 'Optional · gemini-2.5-flash-tts for single-request multi-speaker' },
      { key: 'GOOGLE_TTS_LANGUAGE', label: 'Language', placeholder: 'en-US' }
    ],
    needs: []
  },
  {
    id: 'voxcpm', label: 'VoxCPM', description: 'VoxCPM speech synthesis.',
    fields: [{ key: 'VOXCPM_API_KEY', label: 'API key', secret: true, required: true, placeholder: 'Enter your VoxCPM API key' }],
    needs: ['VOXCPM_API_KEY']
  },
  {
    id: 'speechsdk', label: 'Speech SDK', description: 'Multi-provider conversation speech, directly or through Speechbase.',
    fields: [
      { key: 'SPEECH_SDK_MODEL', label: 'Model', placeholder: 'openai/gpt-4o-mini-tts' },
      { key: 'SPEECH_SDK_VOICE_A', label: 'Voice A', placeholder: 'alloy' },
      { key: 'SPEECH_SDK_VOICE_B', label: 'Voice B', placeholder: 'echo' },
      { key: 'SPEECHBASE_API_KEY', label: 'Speechbase API key', secret: true, placeholder: 'Optional gateway key' },
      { key: 'OPENAI_API_KEY', label: 'OpenAI API key', secret: true, placeholder: 'Required for OpenAI speech models' }
    ],
    needs: []
  }
];

const provider_map = new Map(providers.map(provider => [provider.id, provider]));
const field_control = /[\u0000-\u001f\u007f]/;

export class TtsSettingsError extends Error {}

const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const has = (value: string | undefined) => typeof value === 'string' && value.trim().length > 0;

const validate = (provider: tts_provider, values: Record<string, string>) => {
  const next = { ...values };
  if (provider.id === 'gradium') {
    const host = next.GRADIUM_HOST;
    if (host && !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host)) throw new TtsSettingsError('invalid gradium host');
    const padding = next.GRADIUM_PADDING_BONUS;
    if (padding && (!/^-?\d+(?:\.\d+)?$/.test(padding) || Number(padding) < -2 || Number(padding) > 5)) throw new TtsSettingsError('invalid gradium padding bonus');
    const gap = next.GRADIUM_TURN_GAP;
    if (gap && (!/^\d+$/.test(gap) || Number(gap) > 250)) throw new TtsSettingsError('invalid gradium turn gap');
    if (next.GRADIUM_REWRITE_RULES && !['en', 'fr', 'fr-be', 'fr-ch', 'de', 'es', 'pt', 'none'].includes(next.GRADIUM_REWRITE_RULES)) throw new TtsSettingsError('invalid gradium rewrite rules');
    const timeout = next.GRADIUM_TIMEOUT_MS;
    if (timeout && (!/^\d+$/.test(timeout) || Number(timeout) < 1 || Number(timeout) > 2147483647)) throw new TtsSettingsError('invalid gradium timeout');
    const retries = next.GRADIUM_RETRIES;
    if (retries && (!/^\d+$/.test(retries) || Number(retries) > 20)) throw new TtsSettingsError('invalid gradium retries');
    const delay = next.GRADIUM_RETRY_DELAY_MS;
    if (delay && (!/^\d+$/.test(delay) || Number(delay) > 2147483647)) throw new TtsSettingsError('invalid gradium retry delay');
    for (const key of ['GRADIUM_VOICE_A', 'GRADIUM_VOICE_B']) {
      if (next[key] && !/^[a-zA-Z0-9_-]{1,100}$/.test(next[key])) throw new TtsSettingsError('invalid gradium voice');
    }
  }
  if (provider.id === 'google') {
    if (next.GOOGLE_TTS_MODEL && !/^[a-zA-Z0-9_.-]{1,100}$/.test(next.GOOGLE_TTS_MODEL)) throw new TtsSettingsError('invalid google speech model');
    if (next.GOOGLE_TTS_LANGUAGE && !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(next.GOOGLE_TTS_LANGUAGE)) throw new TtsSettingsError('invalid google language');
  }
  if (provider.id === 'edge' || provider.id === 'google') {
    for (const key of provider.fields.map(field => field.key)) {
      if (next[key] && !/^[a-zA-Z0-9-]{3,100}$/.test(next[key])) throw new TtsSettingsError('invalid voice');
    }
  }
  if (provider.id === 'openrouter') {
    for (const key of ['OPENROUTER_TTS_VOICE_A', 'OPENROUTER_TTS_VOICE_B']) {
      if (next[key] && !/^[a-zA-Z0-9_./:-]{1,100}$/.test(next[key])) throw new TtsSettingsError('invalid voice');
    }
    if (next.OPENROUTER_TTS_MODEL && !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.:-]{1,160}$/.test(next.OPENROUTER_TTS_MODEL)) throw new TtsSettingsError('invalid TTS model');
  }
  if (provider.id === 'eleven') {
    if (next.ELEVEN_TTS_MODEL && !/^eleven_[a-zA-Z0-9_-]{1,100}$/.test(next.ELEVEN_TTS_MODEL)) throw new TtsSettingsError('invalid ElevenLabs speech model');
    if (next.ELEVEN_STT_MODEL && !['scribe_v1','scribe_v2','scribe_v3'].includes(next.ELEVEN_STT_MODEL)) throw new TtsSettingsError('invalid ElevenLabs transcription model');
    for (const key of ['ELEVEN_VOICE_A', 'ELEVEN_VOICE_B']) {
      if (next[key] && !/^[a-zA-Z0-9_-]{1,100}$/.test(next[key])) throw new TtsSettingsError('invalid voice');
    }
  }
  if (provider.id === 'speechsdk') {
    if (next.SPEECH_SDK_MODEL && !/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]{1,100}$/.test(next.SPEECH_SDK_MODEL)) throw new TtsSettingsError('invalid speech model');
    for (const key of ['SPEECH_SDK_VOICE_A', 'SPEECH_SDK_VOICE_B']) {
      if (next[key] && !/^[a-zA-Z0-9_-]{1,100}$/.test(next[key])) throw new TtsSettingsError('invalid voice');
    }
  }
  for (const [key, value] of Object.entries(next)) {
    if (field_control.test(value)) throw new TtsSettingsError(`invalid ${key.toLowerCase()}`);
    if (value.length > 1000) throw new TtsSettingsError(`invalid ${key.toLowerCase()}`);
  }
  return next;
};

export const tts_settings = (environment: tts_env = process.env) => {
  const active = has(environment.TTS_PROVIDER) ? environment.TTS_PROVIDER!.trim() : 'edge';
  return {
    active: active==='elevenlabs' ? 'eleven' : provider_map.has(active) ? active : 'edge',
    transcription: environment.TRANSCRIPTION_PROVIDER || 'openai',
    providers: providers.map(provider => {
      const values: Record<string, string | null> = {};
      let configured = provider.needs.every(key => has(environment[key]));
      for (const field of provider.fields) {
        const value = has(environment[field.key]) ? environment[field.key]!.trim() : field.key==='ELEVEN_API_KEY' ? environment.ELEVENLABS_API_KEY?.trim() || '' : '';
        if (field.secret) {
          values[field.key] = null;
          if (value) values[`${field.key}Set`] = 'true';
        } else {
          values[field.key] = value;
        }
      }
      if (provider.id === 'eleven') configured = (has(environment.ELEVEN_API_KEY) || has(environment.ELEVENLABS_API_KEY)) && has(environment.ELEVEN_VOICE_A);
      return {
        id: provider.id,
        label: provider.label,
        ...provider_branding(provider.id),
        description: provider.description,
        expressiveTags: podcast_tag_dialect(provider.id, environment) !== 'plain',
        needs: provider.needs,
        fields: provider.fields.map(field => ({ ...field, secret: !!field.secret })),
        configured,
        values
      };
    })
  };
};

type tts_input = { provider?: unknown; values?: unknown; activate?: unknown; transcription?: unknown };

export const save_tts_settings = (input: tts_input, environment: tts_env = process.env, directory = process.cwd()) => {
  const requested = clean(input.provider);
  const id = requested==='elevenlabs' ? 'eleven' : requested;
  const provider = provider_map.get(id);
  if (!provider) throw new TtsSettingsError('unsupported speech provider');
  const raw = input.values && typeof input.values === 'object' && !Array.isArray(input.values) ? input.values as Record<string, unknown> : {};
  const known = new Set(provider.fields.map(field => field.key));
  const incoming: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!known.has(key)) continue;
    const text = clean(value);
    if (text) incoming[key] = text;
  }
  // Keep existing secrets when the form leaves the password field blank.
  for (const field of provider.fields) {
    if (!field.secret || incoming[field.key]) continue;
    const existing = has(environment[field.key]) ? environment[field.key]!.trim() : '';
    if (existing) incoming[field.key] = existing;
  }
  if (provider.id === 'eleven' && !incoming.ELEVEN_API_KEY && has(environment.ELEVENLABS_API_KEY)) incoming.ELEVEN_API_KEY = environment.ELEVENLABS_API_KEY!.trim();
  const values = validate(provider, incoming);
  const active = input.activate !== false;
  const stt = input.transcription === true && ['gradium','eleven'].includes(id);
  const required = active ? provider.needs : provider.needs.filter(key => key.endsWith('API_KEY'));
  const missing = required.find(key => !has(values[key]));
  if (missing) throw new TtsSettingsError(`${missing} is required`);
  const updates: Record<string, string | null> = active ? { TTS_PROVIDER: id } : {};
  if (stt) updates.TRANSCRIPTION_PROVIDER = id === 'eleven' ? 'elevenlabs' : id;
  if (id==='eleven' && values.ELEVEN_API_KEY) updates.ELEVENLABS_API_KEY=values.ELEVEN_API_KEY;
  for (const field of provider.fields) {
    // Optional/advanced fields left blank are cleared so the default takes over.
    const value = values[field.key];
    if (field.secret) {
      if (value) updates[field.key] = value;
    } else if (active || Object.hasOwn(raw, field.key)) {
      updates[field.key] = value || null;
    }
  }
  update_env_file(directory, updates);
  const target = environment === process.env ? process.env : environment;
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) delete target[key];
    else target[key] = value;
  }
  return tts_settings(environment);
};
