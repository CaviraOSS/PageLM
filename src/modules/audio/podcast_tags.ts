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
export function podcast_tag_dialect(provider: string, env: Env = process.env): TagDialect {
  if (provider === 'gradium') return 'gradium';
  if (provider === 'eleven' || provider === 'elevenlabs') return elevenModels.has(env.ELEVEN_TTS_MODEL || '') ? 'eleven' : 'plain';
  if (provider === 'openrouter') {
    const model = env.OPENROUTER_TTS_MODEL || '';
    if (routerModels.has(model)) return 'eleven';
    if (['fish-audio/s2-pro', 'fish-audio/s2.1-pro', 'fish-audio/s2.1-pro:free'].includes(model)) return 'fish';
    return 'plain';
  }
  if (provider === 'speechsdk') {
    const [backend, model] = (env.SPEECH_SDK_MODEL || '').split('/');
    if (backend === 'elevenlabs' && elevenModels.has(model)) return 'eleven';
    if (backend === 'inworld' && ['inworld-tts-2', 'inworld-tts-2-flash'].includes(model)) return 'inworld';
    if (backend === 'fish-audio' && ['s3-pro', 's3-pro-free', 's2.1-pro', 's2-pro'].includes(model)) return 'fish';
  }
  return 'plain';
}
export function podcast_tag_prompt(dialect: TagDialect) {
  if (dialect === 'plain') return 'Write only spoken dialogue, without stage directions, audio cues, bracketed tags, Markdown or XML.';
  return 'Use natural interruptions, reactions and contrasting delivery. Use occasional inline audio cues (around 3–6 across the whole episode, no more than two per turn) only where they improve the conversation. Allowed audio cues: ' +
    tags[dialect].map(tag => '[' + tag + ']').join(' ') + '. Use the exact lowercase tags, without parameters. Never invent tags, use SSML, or narrate stage directions. Each turn must still contain spoken words.';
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
