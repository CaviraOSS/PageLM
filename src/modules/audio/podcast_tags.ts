// Only enable inline controls on explicitly verified model families.
// Docs: https://docs.gradium.ai/guides/conversation-tags
// https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4
// https://openrouter.ai/elevenlabs/eleven-v3
// https://docs.fish.audio/developer-guide/integrations/hermes-agent
// https://docs.inworld.ai/tts/capabilities/steering
type Env = Record<string, string | undefined>;
export type TagDialect = 'gradium' | 'eleven' | 'fish' | 'inworld' | 'plain';
const tags: Record<TagDialect, string[]> = {
  gradium: ['affectionate', 'dramatic', 'happy', 'playful', 'surprised', 'whispering', 'soothing', 'curious', 'excited', 'encouraging', 'laughter', 'sigh', 'breath', 'none'],
  eleven: ['curious', 'excited', 'happy', 'sad', 'whispers', 'laughs', 'sighs', 'clears throat', 'exhales', 'dramatic'],
  fish: ['excited', 'whispering', 'angry', 'sighs', 'softly'],
  inworld: ['laugh', 'sigh', 'breathe'],
  plain: []
};
const elevenModels = new Set(['eleven_v3', 'eleven_v4', 'eleven_v4_turbo']);
const routerModels = new Set(['elevenlabs/eleven-v3', 'elevenlabs/eleven-v4', 'elevenlabs/eleven-v4-turbo']);
const fishModels = new Set(['fish-audio/s2-pro', 'fish-audio/s2.1-pro', 'fish-audio/s2.1-pro:free']);
const speechsdkFish = new Set(['s3-pro', 's3-pro-free', 's2.1-pro', 's2-pro']);

export function podcast_tag_dialect_for(provider: string, model = ''): TagDialect {
  if (provider === 'gradium') return 'gradium';
  if (provider === 'eleven' || provider === 'elevenlabs') return elevenModels.has(model) ? 'eleven' : 'plain';
  if (provider === 'openrouter') {
    if (routerModels.has(model)) return 'eleven';
    if (fishModels.has(model)) return 'fish';
    return 'plain';
  }
  if (provider === 'speechsdk') {
    const [backend, name] = model.split('/');
    if (backend === 'elevenlabs' && elevenModels.has(name)) return 'eleven';
    if (backend === 'inworld' && ['inworld-tts-2', 'inworld-tts-2-flash'].includes(name)) return 'inworld';
    if (backend === 'fish-audio' && speechsdkFish.has(name)) return 'fish';
  }
  return 'plain';
}

export function podcast_tag_dialect(provider: string, env: Env = process.env): TagDialect {
  if (provider === 'gradium') return 'gradium';
  if (provider === 'eleven' || provider === 'elevenlabs') return podcast_tag_dialect_for(provider, env.ELEVEN_TTS_MODEL || '');
  if (provider === 'openrouter') return podcast_tag_dialect_for(provider, env.OPENROUTER_TTS_MODEL || '');
  if (provider === 'speechsdk') return podcast_tag_dialect_for(provider, env.SPEECH_SDK_MODEL || '');
  return 'plain';
}

// Canonical learner-facing expression cues mapped to each provider's documented
// native cues. Anything without a native entry degrades to plain spoken prose.
export const podcast_expression_cues = ['curious', 'excited', 'happy', 'sad', 'laugh', 'sigh', 'whisper', 'dramatic', 'surprised', 'pause', 'emphasis'] as const;
export type PodcastExpressionCue = typeof podcast_expression_cues[number];

const expression_native: Record<string, Partial<Record<TagDialect, string>>> = {
  curious: { gradium: 'curious', eleven: 'curious' },
  excited: { gradium: 'excited', eleven: 'excited', fish: 'excited' },
  happy: { gradium: 'happy', eleven: 'happy' },
  sad: { eleven: 'sad' },
  laugh: { gradium: 'laughter', eleven: 'laughs', inworld: 'laugh' },
  sigh: { gradium: 'sigh', eleven: 'sighs', fish: 'sighs', inworld: 'sigh' },
  whisper: { gradium: 'whispering', eleven: 'whispers', fish: 'whispering' },
  dramatic: { gradium: 'dramatic', eleven: 'dramatic' },
  surprised: { gradium: 'surprised' },
};

export const podcast_is_expression_cue = (cue: string) => (podcast_expression_cues as readonly string[]).includes(cue);

export function podcast_expression_support(dialect: TagDialect) {
  return {
    dialect,
    nativeTags: tags[dialect].filter(tag => tag !== 'none'),
    cues: podcast_expression_cues.filter(cue =>
      cue === 'pause' || cue === 'emphasis' || !!expression_native[cue]?.[dialect]
    ),
  };
}

export function podcast_native_expression(cue: string, dialect: TagDialect): string | null {
  return expression_native[cue.toLowerCase()]?.[dialect] ?? null;
}

// Convert canonical expression cues to provider-native tags where the selected
// provider/model documents support them. Unsupported cues are removed; pauses
// degrade to punctuation so nothing is ever read aloud as bracketed words.
export function prepare_podcast_speech(text: string, dialect: TagDialect): string {
  const mapped = text.replace(/\[([^\]\n]+)\]/g, (whole, raw: string) => {
    const cue = raw.trim().toLowerCase();
    if (!podcast_is_expression_cue(cue)) return whole;
    const native = expression_native[cue]?.[dialect];
    if (native) return '[' + native + ']';
    if (cue === 'pause') return ', ';
    if (cue === 'emphasis') return '';
    return whole;
  });
  return clean_podcast_turn(mapped, dialect);
}

export function podcast_tag_prompt(dialect: TagDialect) {
  if (dialect === 'plain') return 'Write only spoken dialogue, without stage directions, audio cues, bracketed tags, Markdown or XML.';
  const canonical = ['curious', 'excited', 'happy', 'laugh', 'sigh', 'whisper', 'dramatic', 'surprised']
    .filter(cue => !!expression_native[cue]?.[dialect])
    .map(cue => '[' + cue + ']');
  return 'Use natural interruptions, reactions and contrasting delivery. Use occasional inline audio cues (around 3–6 across the whole episode, no more than two per turn) only where they improve the conversation. Allowed audio cues: ' +
    tags[dialect].map(tag => '[' + tag + ']').join(' ') + '.' +
    (canonical.length ? ' You may also write expression cues ' + canonical.join(' ') + ' and use [pause] or [emphasis] sparingly.' : ' You may also use [pause] or [emphasis] sparingly.') +
    ' Use the exact lowercase tags, without parameters. Never invent tags, use SSML, or narrate stage directions. Each turn must still contain spoken words.';
}
// Only allow the dialect's explicitly supported cues. Strip malformed and
// foreign tags rather than reading them aloud or sending invalid instructions.
// Keep ordinary bracketed educational content (e.g. [Na+], [1, 2]) intact.
export function clean_podcast_turn(text: string, dialect: TagDialect): string {
  let kept = 0;
  const cleaned = text
    .replace(/!?\[([^\]\n]*)\]\([^\n)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\[\[([^\]\n]*)\]\]/g, ' ')
    .replace(/\[([^\]\n]+)\]/g, (whole, raw: string) => {
      const cue = raw.trim().toLowerCase();
      if (tags[dialect].includes(cue)) return kept++ < 2 ? whole.replace(raw, cue) : ' ';
      if (/^[a-z][a-z _-]*(?::[\d.]+)?$/i.test(raw.trim()) && (raw.trim() !== raw.trim().toUpperCase() || Object.values(tags).some(list => list.includes(cue)))) return ' ';
      return whole;
    })
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(cleaned.replace(/\[[^\]]*\]/g, '')) ? cleaned : '';
}
