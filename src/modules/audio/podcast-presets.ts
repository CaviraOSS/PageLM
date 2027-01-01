// Shared client-safe podcast presets used by both the studio UI and the backend.

export type PodcastLanguage = {
  code: string;
  label: string;
  edge: [string, string];
  bcp47: string;
};

export const podcast_languages: PodcastLanguage[] = [
  { code: 'en', label: 'English', edge: ['en-US-AvaNeural', 'en-US-AndrewNeural'], bcp47: 'en-US' },
  { code: 'es', label: 'Español', edge: ['es-ES-ElviraNeural', 'es-ES-AlvaroNeural'], bcp47: 'es-ES' },
  { code: 'fr', label: 'Français', edge: ['fr-FR-DeniseNeural', 'fr-FR-HenriNeural'], bcp47: 'fr-FR' },
  { code: 'de', label: 'Deutsch', edge: ['de-DE-KatjaNeural', 'de-DE-ConradNeural'], bcp47: 'de-DE' },
  { code: 'hi', label: 'हिन्दी', edge: ['hi-IN-SwaraNeural', 'hi-IN-MadhavNeural'], bcp47: 'hi-IN' },
  { code: 'pt', label: 'Português', edge: ['pt-BR-FranciscaNeural', 'pt-BR-AntonioNeural'], bcp47: 'pt-BR' },
  { code: 'it', label: 'Italiano', edge: ['it-IT-ElsaNeural', 'it-IT-DiegoNeural'], bcp47: 'it-IT' },
  { code: 'ja', label: '日本語', edge: ['ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'], bcp47: 'ja-JP' },
  { code: 'ko', label: '한국어', edge: ['ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'], bcp47: 'ko-KR' },
  { code: 'zh', label: '中文', edge: ['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural'], bcp47: 'zh-CN' },
  { code: 'ar', label: 'العربية', edge: ['ar-SA-ZariyahNeural', 'ar-SA-HamedNeural'], bcp47: 'ar-SA' },
  { code: 'ru', label: 'Русский', edge: ['ru-RU-SvetlanaNeural', 'ru-RU-DmitryNeural'], bcp47: 'ru-RU' },
  { code: 'tr', label: 'Türkçe', edge: ['tr-TR-EmelNeural', 'tr-TR-AhmetNeural'], bcp47: 'tr-TR' },
  { code: 'nl', label: 'Nederlands', edge: ['nl-NL-ColetteNeural', 'nl-NL-MaartenNeural'], bcp47: 'nl-NL' },
];

export const podcast_language_label = (code: string | undefined) =>
  podcast_languages.find(item => item.code === code)?.label || code || 'English';

export const podcast_language_bcp47 = (code: string | undefined) => {
  if (!code) return 'en-US';
  if (code.includes('-')) return code;
  return podcast_languages.find(item => item.code === code)?.bcp47 || code;
};

export const edge_voices_for_language = (code: string | undefined): [string, string] => {
  const normalized = (code || 'en').split('-')[0].toLowerCase();
  return podcast_languages.find(item => item.code === normalized)?.edge || podcast_languages[0].edge;
};

export type PodcastPersonaPreset = {
  id: string;
  label: string;
  description: string;
  role: string;
  persona: string;
};

export const podcast_persona_presets: PodcastPersonaPreset[] = [
  {
    id: 'guide',
    label: 'Expert guide',
    description: 'Patient, structured explanations with clear analogies.',
    role: 'Expert guide',
    persona: 'Explains ideas step by step with clear analogies, checks understanding and stays warm and precise.',
  },
  {
    id: 'learner',
    label: 'Curious learner',
    description: 'Asks sharp questions and restates ideas simply.',
    role: 'Curious learner',
    persona: 'Asks sharp clarifying questions, reacts with genuine curiosity and restates ideas in simpler words.',
  },
  {
    id: 'coach',
    label: 'Exam coach',
    description: 'High-yield exam points, model answers and traps.',
    role: 'Exam coach',
    persona: 'Focuses on high-yield exam points, model answers, common traps and quick recall checks.',
  },
  {
    id: 'skeptic',
    label: 'Debate partner',
    description: 'Respectfully challenges claims and probes assumptions.',
    role: 'Thoughtful skeptic',
    persona: 'Respectfully challenges claims, probes assumptions and compares alternative interpretations with evidence.',
  },
  {
    id: 'storyteller',
    label: 'Storyteller',
    description: 'Vivid scenes, history and concrete examples.',
    role: 'Storyteller',
    persona: 'Uses vivid scenes, historical anecdotes and concrete examples to anchor every idea.',
  },
  {
    id: 'peer',
    label: 'Study buddy',
    description: 'Friendly, casual and encouraging.',
    role: 'Study buddy',
    persona: 'Friendly, casual and encouraging; uses everyday examples and keeps things concise.',
  },
  {
    id: 'professor',
    label: 'Professor',
    description: 'Rigorous definitions, evidence and terminology.',
    role: 'Professor',
    persona: 'Uses rigorous academic framing, precise definitions, evidence and accurate terminology.',
  },
  {
    id: 'producer',
    label: 'Producer',
    description: 'Signposts chapters and recaps takeaways.',
    role: 'Producer',
    persona: 'Keeps the pace tight, signposts chapters and summarizes takeaways along the way.',
  },
];

export const default_podcast_hosts = {
  A: {
    name: 'Alex',
    role: 'Expert guide',
    persona: podcast_persona_presets[0].persona,
    preset: 'guide',
  },
  B: {
    name: 'Sam',
    role: 'Curious learner',
    persona: podcast_persona_presets[1].persona,
    preset: 'learner',
  },
};

export const podcast_expression_catalog = [
  { id: 'curious', label: 'Curious' },
  { id: 'excited', label: 'Excited' },
  { id: 'happy', label: 'Happy' },
  { id: 'sad', label: 'Sad' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'sigh', label: 'Sigh' },
  { id: 'whisper', label: 'Whisper' },
  { id: 'dramatic', label: 'Dramatic' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'pause', label: 'Pause' },
  { id: 'emphasis', label: 'Emphasis' },
] as const;

export type SpeechProviderDefaults = {
  models: string[];
  voices: string[];
};

export const speech_provider_defaults: Record<string, SpeechProviderDefaults> = {
  openai: {
    models: ['tts-1', 'tts-1-hd', 'gpt-4o-mini-tts'],
    voices: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'],
  },
  eleven: {
    models: ['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_turbo_v2_5', 'eleven_v3', 'eleven_v4', 'eleven_v4_turbo'],
    voices: [],
  },
  openrouter: {
    models: ['hexgrad/kokoro-82m', 'elevenlabs/eleven-v3', 'fish-audio/s2-pro'],
    voices: ['af_heart', 'am_adam', 'af_bella', 'am_michael'],
  },
  google: {
    models: ['gemini-2.5-flash-tts'],
    voices: ['en-US-Neural2-F', 'en-US-Neural2-D', 'Kore', 'Charon'],
  },
  edge: {
    models: [],
    voices: ['en-US-AvaNeural', 'en-US-AndrewNeural', 'en-US-JennyNeural', 'en-US-GuyNeural'],
  },
  gradium: {
    models: ['full-duplex-tts'],
    voices: [],
  },
  speechsdk: {
    models: ['openai/gpt-4o-mini-tts', 'elevenlabs/eleven_v3', 'google/gemini-2.5-flash-preview-tts', 'fish-audio/s2-pro', 'inworld/inworld-tts-2'],
    voices: ['alloy', 'echo', 'nova', 'shimmer'],
  },
  voxcpm: {
    models: [],
    voices: [],
  },
};
