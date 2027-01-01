import { read_generation_evidence } from '../workspace/generation-evidence.ts';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { study_model, parse_json_text } from '../ai/route.ts';
import { output_format } from '../ai/schema.ts';
import { files_full, list_files, open_db, owner_key, save_file_in_tx } from '../db/sqlite.ts';
import { delete_artifact_by_payload, ensure_legacy_projection, find_artifact_by_payload, register_payload_adapter, save_artifact, type ArtifactScopeInput } from '../workspace/artifacts.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { voxcpm } from './voxcpm.ts';
import { sdk_audio } from '../../providers/speechsdk/index.ts';
import { gradium_audio, spoken_text, type gradium_word } from '../../providers/gradium/index.ts';
import { transcode } from './ffmpeg.ts';
import { podcast_tag_dialect, podcast_tag_prompt, clean_podcast_turn } from './podcast_tags.ts';
import { record_event } from '../ai/learning.ts';

const script = z.object({ title: z.string().trim().min(1).max(500), summary: z.string().max(4000), segments: z.array(z.object({ spk: z.enum(['A', 'B']), md: z.string().trim().min(1).max(1200) }).strip()).min(8).max(16) }).strict();
const format = output_format(script);
type segment = z.infer<typeof script>['segments'][number];
let jobs: ReturnType<typeof realtime_jobs> | undefined, database: DatabaseSync | undefined;
export const podcast_styles = ['explainer', 'deep-dive', 'quick-review', 'exam-prep', 'story', 'debate'] as const;
export const podcast_lengths = ['short', 'standard', 'long'] as const;
export type podcast_style = typeof podcast_styles[number];
export type podcast_length = typeof podcast_lengths[number];
const style_guides: Record<podcast_style, string> = {
  explainer: 'Explain ideas clearly and progressively, checking understanding as you go.',
  'deep-dive': 'Go deeper into mechanisms, evidence, examples and common misconceptions.',
  'quick-review': 'Keep it brisk and focused on the highest-yield facts for revision.',
  'exam-prep': 'Frame key ideas as likely exam questions, model answers and traps to avoid.',
  story: 'Use a narrative through-line with concrete scenes and examples.',
  debate: 'Have the hosts respectfully test different interpretations and evidence.'
};
const length_targets: Record<podcast_length, string> = {
  short: 'Keep it compact: exactly 8 tight alternating segments.',
  standard: 'Use 10 to 12 alternating segments with a clear beginning, middle and recap.',
  long: 'Use 14 to 16 alternating segments and explore subtopics thoroughly before a final recap.'
};
export const init_podcast_schema = (store: DatabaseSync) => {
  store.exec('create table if not exists podcasts (id text primary key, owner text not null, audio blob not null, created integer not null); create index if not exists podcasts_owner on podcasts(owner, created)');
  store.exec('create table if not exists podcast_meta (id text primary key, owner text not null, topic text not null, title text not null, summary text not null, style text not null, format_length text not null, script text not null, created integer not null); create index if not exists podcast_meta_owner on podcast_meta(owner, created)');
};
register_payload_adapter('podcast', {
  payloadDb: 'podcasts',
  open: () => db(),
  initialize: init_podcast_schema,
  exists: (tx, schema, owner, id) => !!tx.prepare(`select 1 from ${schema}.podcasts where id = ? and owner = ?`).get(id, owner),
  remove: (tx, schema, owner, id) => {
    const removed = Number(tx.prepare(`delete from ${schema}.podcasts where owner = ? and id = ?`).run(owner, id).changes) > 0;
    tx.prepare(schema === 'main' ? 'delete from podcast_meta where owner = ? and id = ?' : `delete from ${schema}.podcast_meta where owner = ? and id = ?`).run(owner, id);
    return removed;
  },
  readContent: (db, _schema, entry) => {
    const row = db.prepare('select topic, title, summary, style, format_length as length, script, created from podcast_meta where owner = ? and id = ?').get(entry.owner, entry.payloadId);
    if (!row) return null;
    let saved: unknown = null;
    try { saved = JSON.parse(String(row.script)); } catch { saved = null; }
    const record = saved && typeof saved === 'object' && 'segments' in saved ? saved as Record<string, unknown> : { segments: saved };
    return {
      topic: String(row.topic), title: String(row.title), summary: String(row.summary), style: String(row.style), length: String(row.length),
      created: Number(row.created), script: { segments: record.segments, starts: Array.isArray(record.starts) ? record.starts : null, wordTimings: Array.isArray(record.wordTimings) ? record.wordTimings : null }
    };
  },
  downloadUrl: id => `/podcast/download/${id}/podcast.mp3`,
});
const db = () => {
  if (database) return database;
  const store = open_db('podcasts.sqlite');
  init_podcast_schema(store);
  return database = store;
};
export const list_podcasts = (token: string, cursor: { at: number; id: string } | null) => {
  const owner = owner_key(token);
  ensure_legacy_projection(owner, ['podcast']);
  const result = list_files(db(), 'podcasts', owner, cursor);
  const rows = db().prepare('select id, topic, title, summary, style, format_length as length from podcast_meta where owner = ?').all(owner);
  const meta = new Map(rows.map(row => [String(row.id), row]));
  return { ...result, files: result.files.map(file => ({ ...(meta.has(String(file.id)) ? { ...file, ...meta.get(String(file.id)) } : file), artifactId: find_artifact_by_payload(owner, 'podcast', String(file.id))?.id ?? null })) };
};
export const podcast_record = (token: string, id: string) => {
  const row = db().prepare('select id, topic, title, summary, style, format_length as length, script, created from podcast_meta where owner = ? and id = ?').get(owner_key(token), id);
  if (!row) return null;
  let saved: unknown = null;
  try { saved = JSON.parse(String(row.script)); } catch { saved = null; }
  const record = saved && typeof saved === 'object' && 'segments' in saved ? saved : { segments: saved };
  const starts = 'starts' in record && Array.isArray(record.starts) ? record.starts : undefined;
  const wordTimings = 'wordTimings' in record && Array.isArray(record.wordTimings) ? record.wordTimings : undefined;
  const payload = { title: String(row.title), summary: String(row.summary), segments: record.segments, starts, wordTimings };
  return { id: String(row.id), topic: String(row.topic), title: payload.title, summary: payload.summary, style: String(row.style), length: String(row.length), created: Number(row.created), script: payload };
};
export const delete_podcast = (token: string, id: string) => !!delete_artifact_by_payload(owner_key(token), 'podcast', id)?.removed;
export const podcasts_full = (token: string) => files_full(db(), 'podcasts', owner_key(token));
export const podcast_audio = (token: string, id: string) => {
  const row = db().prepare('select audio from podcasts where id = ? and owner = ?').get(id, owner_key(token));
  return row?.audio instanceof Uint8Array ? row.audio : null;
};

const speech_word_count = (text: string) => spoken_text(text).replace(/\[[^\]]*\]|<[^>]*>/g, ' ').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function build_gradium_timings(segments: segment[], events: gradium_word[]) {
  if (!segments.length || !events.length) return null;
  const wordTimings: { text: string; start: number; end: number }[][] = segments.map(() => []);
  const expected = segments.map(segment => Math.max(1, speech_word_count(segment.md)));
  const queues = [0, 1].map(speaker => segments.map((_, index) => index).filter(index => (segments[index].spk === 'A' ? 0 : 1) === speaker));
  const pointers = [0, 0], consumed = [0, 0];
  const ordered = [...events].sort((a, b) => a.start - b.start);
  for (const event of ordered) {
    let speaker = event.speaker === 1 ? 1 : 0;
    let list = queues[speaker];
    if (!list.length) { speaker = speaker === 0 ? 1 : 0; list = queues[speaker]; }
    if (!list.length) continue;
    let position = pointers[speaker];
    while (position < list.length && consumed[speaker] >= expected[list[position]]) { position++; consumed[speaker] = 0; }
    pointers[speaker] = position;
    const turn = list[Math.min(position, list.length - 1)];
    wordTimings[turn].push({ text: event.text, start: event.start, end: event.end });
    consumed[speaker] += Math.max(1, speech_word_count(event.text));
  }
  if (wordTimings.some(list => !list.length)) return null;
  const starts = wordTimings.map(list => list[0].start);
  for (let index = 1; index < starts.length; index++) if (!(starts[index] > starts[index - 1])) return null;
  return { starts, wordTimings };
}

const normalize_word = (word: string) => word.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

export function align_podcast_words(segments: segment[], events: { text: string; start: number; end: number }[]) {
  const script: { text: string; display: string; seg: number }[] = [];
  segments.forEach((segment, seg) => {
    const text = spoken_text(segment.md).replace(/\[[^\]]*\]|<[^>]*>/g, ' ');
    for (const word of text.split(/\s+/).filter(Boolean)) script.push({ text: normalize_word(word), display: word, seg });
  });
  const audio: { text: string; start: number; end: number }[] = [];
  for (const event of events) {
    const pieces = event.text.trim().split(/\s+/).filter(Boolean);
    if (!pieces.length) continue;
    if (pieces.length === 1) { audio.push({ text: pieces[0], start: event.start, end: event.end }); continue; }
    const total = pieces.reduce((sum, piece) => sum + Math.max(1, piece.length), 0) || 1;
    let elapsed = 0;
    for (const piece of pieces) {
      const from = event.start + (elapsed / total) * (event.end - event.start);
      elapsed += Math.max(1, piece.length);
      const to = event.start + (elapsed / total) * (event.end - event.start);
      audio.push({ text: piece, start: from, end: to });
    }
  }
  const n = script.length, m = audio.length;
  if (!n || !m) return null;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const a = script[i].text, b = normalize_word(audio[j].text);
      dp[i][j] = a && b && a === b ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const matched = new Map<number, number>();
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (script[i].text && script[i].text === normalize_word(audio[j].text)) { matched.set(i, j); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  if (!matched.size) return null;
  const anchors = [...matched.keys()].sort((a, b) => a - b);
  const wordTimings: { text: string; start: number; end: number }[][] = segments.map(() => []);
  let audioZero = audio[0].start;
  for (let idx = 0; idx < n; idx++) {
    let start: number, end: number;
    const exact = matched.get(idx);
    if (exact !== undefined) {
      start = audio[exact].start;
      end = audio[exact].end;
      audioZero = end;
    } else {
      let prev = -1, next = -1;
      for (let k = idx - 1; k >= 0; k--) if (matched.has(k)) { prev = k; break; }
      for (let k = idx + 1; k < n; k++) if (matched.has(k)) { next = k; break; }
      if (prev >= 0 && next >= 0) {
        const from = audio[matched.get(prev)!].end;
        const to = audio[matched.get(next)!].start;
        const steps = next - prev;
        start = from + ((idx - prev) / steps) * Math.max(0, to - from);
        end = from + ((idx - prev + 1) / steps) * Math.max(0, to - from);
      } else if (next >= 0) {
        const target = audio[matched.get(next)!].start;
        start = Math.max(0, target - (next - idx) * 0.1);
        end = Math.min(target, start + 0.1);
      } else {
        start = audioZero;
        end = start + 0.1;
        audioZero = end;
      }
    }
    wordTimings[script[idx].seg].push({ text: script[idx].display, start, end });
  }
  if (wordTimings.some(list => !list.length)) return null;
  const starts = wordTimings.map(list => list[0].start);
  for (let index = 1; index < starts.length; index++) if (!(starts[index] > starts[index - 1])) return null;
  return { starts, wordTimings };
}

export const save_podcast_timings = (token: string, id: string, starts: number[], wordTimings: { text: string; start: number; end: number }[][]) => {
  const row = db().prepare('select script from podcast_meta where owner = ? and id = ?').get(owner_key(token), id);
  if (!row) return false;
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(String(row.script)); } catch { return false; }
  if (!parsed || typeof parsed !== 'object') return false;
  const next = { ...parsed, starts, wordTimings };
  return !!db().prepare('update podcast_meta set script = ? where owner = ? and id = ?').run(JSON.stringify(next), owner_key(token), id).changes;
};

export const synthesize = async (segments: segment[], key: string, request: typeof fetch = fetch, progress?: (index: number) => void, provider: 'openai' | 'openrouter' | 'eleven' | 'google' | 'voxcpm' | 'edge' = 'openai', google?: (text: string, voice: string) => Promise<Uint8Array>, edge?: (text: string, voice: string) => AsyncIterable<Uint8Array>, turnStart?: (seconds: number) => void) => {
  const chunks: Buffer[] = [];
  let total = 0;
  const client = provider === 'google' && !google ? new (await import('@google-cloud/text-to-speech')).v1beta1.TextToSpeechClient() : null;
  try {
  const elevenModel = process.env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2';
  const elevenVoiceA = process.env.ELEVEN_VOICE_A;
  const elevenVoiceB = process.env.ELEVEN_VOICE_B || process.env.ELEVEN_VOICE_A;
  if (provider === 'eleven' && segments.length > 1 && /^eleven_v[34](?:[_-]|$)/.test(elevenModel) && elevenVoiceA && elevenVoiceB && elevenVoiceA !== elevenVoiceB) {
    const dialogue = segments.map(segment => ({ text: clean_podcast_turn(segment.md, podcast_tag_dialect(provider)), voice: segment.spk === 'A' ? elevenVoiceA : elevenVoiceB, original: segment }));
    if (dialogue.some(turn => !turn.text)) throw new Error('invalid speech text');
    if (dialogue.some(turn => !/^[a-zA-Z0-9_-]{1,100}$/.test(turn.voice))) throw new Error('invalid voice');
    const batches: { inputs: { text: string; voice_id: string }[]; last: number }[] = [];
    let batch: { inputs: { text: string; voice_id: string }[]; last: number } | null = null, size = 0;
    for (const [index, turn] of dialogue.entries()) {
      if (!batch || size + turn.text.length > 2000) { batch = { inputs: [], last: index }; batches.push(batch); size = 0; }
      batch.inputs.push({ text: turn.text, voice_id: turn.voice });
      batch.last = index;
      size += turn.text.length;
    }
    for (const item of batches) {
      const response = await request('https://api.elevenlabs.io/v1/text-to-dialogue?output_format=pcm_24000', {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ inputs: item.inputs, model_id: elevenModel }),
        redirect: 'error', signal: AbortSignal.timeout(180000)
      });
      if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw new Error('speech failed'); }
      const reader = response.body.getReader(), before = total;
      try {
        for (;;) {
          const part = await reader.read(); if (part.done) break;
          total += part.value.length;
          if (total > 32 * 1024 * 1024) throw new Error('audio too large');
          chunks.push(Buffer.from(part.value));
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (total === before || (total - before) % 2) throw new Error('invalid audio');
      progress?.(item.last);
    }
  } else if (provider === 'google' && !google && segments.length > 1 && /gemini[^/]*tts/i.test(process.env.GOOGLE_TTS_MODEL || '')) {
    const googleModel = process.env.GOOGLE_TTS_MODEL!.trim();
    const googleVoiceA = process.env.TTS_VOICE_GOOGLE || 'Kore';
    const googleVoiceB = process.env.TTS_VOICE_ALT_GOOGLE || 'Charon';
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(googleVoiceA) || !/^[a-zA-Z0-9_-]{1,100}$/.test(googleVoiceB)) throw new Error('invalid voice');
    const language = process.env.GOOGLE_TTS_LANGUAGE || 'en-US';
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(language)) throw new Error('invalid language');
    const dialogue = segments.map(segment => ({ speaker: segment.spk, text: clean_podcast_turn(segment.md, 'plain'), original: segment }));
    if (dialogue.some(turn => !turn.text)) throw new Error('invalid speech text');
    if (!client) throw new Error('speech client unavailable');
    const batches: { turns: { speaker: string; text: string }[]; last: number }[] = [];
    let batch: { turns: { speaker: string; text: string }[]; last: number } | null = null, size = 0;
    for (const [index, turn] of dialogue.entries()) {
      const bytes = Buffer.byteLength(turn.text);
      if (!batch || size + bytes > 3800) { batch = { turns: [], last: index }; batches.push(batch); size = 0; }
      batch.turns.push({ speaker: turn.speaker, text: turn.text });
      batch.last = index;
      size += bytes;
    }
    for (const item of batches) {
      const [response] = await client.synthesizeSpeech({
        input: { multiSpeakerMarkup: { turns: item.turns } },
        voice: {
          languageCode: language,
          modelName: googleModel,
          multiSpeakerVoiceConfig: { speakerVoiceConfigs: [
            { speakerAlias: 'A', speakerId: googleVoiceA },
            { speakerAlias: 'B', speakerId: googleVoiceB },
          ] },
        },
        audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 24000 },
      }, { timeout: 120000 });
      if (!response.audioContent) throw new Error('empty audio');
      const audio = typeof response.audioContent === 'string' ? Buffer.from(response.audioContent, 'base64') : Buffer.from(response.audioContent);
      total += audio.length;
      if (!audio.length || audio.length % 2 || total > 32 * 1024 * 1024) throw new Error('invalid audio');
      chunks.push(audio);
      progress?.(item.last);
    }
  } else {
  for (const [index, original] of segments.entries()) {
    const segment = { ...original, md: clean_podcast_turn(original.md, podcast_tag_dialect(provider)) };
    if (!segment.md) throw new Error('invalid speech text');
    turnStart?.(total / 48000);
    if (provider === 'edge') {
      const voice = segment.spk === 'A' ? process.env.TTS_VOICE_EDGE || 'en-US-AvaNeural' : process.env.TTS_VOICE_ALT_EDGE || 'en-US-AndrewNeural';
      if (!/^[a-zA-Z0-9-]{3,100}$/.test(voice)) throw new Error('invalid voice');
      const stream = edge ? edge(segment.md, voice) : new (await import('node-edge-tts')).EdgeTTS({ voice, lang: voice.split('-').slice(0, 2).join('-'), outputFormat: 'audio-24khz-96kbitrate-mono-mp3', timeout: 30000 }).streamAudio(segment.md);
      const parts: Buffer[] = [];
      let size = 0;
      for await (const item of stream) {
        if (!(item instanceof Uint8Array)) continue;
        size += item.length; if (size > 8 * 1024 * 1024) throw new Error('audio too large');
        parts.push(Buffer.from(item));
      }
      if (!size) throw new Error('empty audio');
      const audio = await transcode(Buffer.concat(parts), ['-f', 'mp3', '-i', 'pipe:0', '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], 32 * 1024 * 1024 - total);
      total += audio.length; chunks.push(audio); progress?.(index);
      continue;
    }
    if (provider === 'voxcpm') {
      const wav = await voxcpm(segment.md, key, request);
      const audio = await transcode(wav, ['-f', 'wav', '-i', 'pipe:0', '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], 32 * 1024 * 1024 - total);
      total += audio.length; chunks.push(audio); progress?.(index);
      continue;
    }
    if (provider === 'openrouter') {
      const voice = segment.spk === 'A' ? process.env.OPENROUTER_TTS_VOICE_A || 'af_heart' : process.env.OPENROUTER_TTS_VOICE_B || 'am_adam';
      const response = await request('https://openrouter.ai/api/v1/audio/speech', {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: process.env.OPENROUTER_TTS_MODEL || 'hexgrad/kokoro-82m', input: segment.md, voice, response_format: 'mp3' }),
        redirect: 'error', signal: AbortSignal.timeout(120000)
      });
      if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw new Error('speech failed'); }
      const reader = response.body.getReader(), parts: Buffer[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read(); if (part.done) break;
          size += part.value.length; if (size > 8 * 1024 * 1024) throw new Error('audio too large');
          parts.push(Buffer.from(part.value));
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (!size) throw new Error('empty audio');
      const audio = await transcode(Buffer.concat(parts), ['-f', 'mp3', '-i', 'pipe:0', '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], 32 * 1024 * 1024 - total);
      total += audio.length; chunks.push(audio); progress?.(index);
      continue;
    }
    if (provider === 'google') {
      const voice = segment.spk === 'A' ? process.env.TTS_VOICE_GOOGLE || 'en-US-Neural2-F' : process.env.TTS_VOICE_ALT_GOOGLE || 'en-US-Neural2-D';
      if (!/^[a-zA-Z0-9-]{3,100}$/.test(voice)) throw new Error('invalid voice');
      let audio: Uint8Array;
      if (google) audio = await google(segment.md, voice);
      else {
        if (!client) throw new Error('speech client unavailable');
        const [response] = await client.synthesizeSpeech({ input: { text: segment.md }, voice: { languageCode: voice.split('-').slice(0, 2).join('-'), name: voice }, audioConfig: { audioEncoding: 'PCM', sampleRateHertz: 24000 } }, { timeout: 60000 });
        if (!response.audioContent) throw new Error('empty audio');
        audio = typeof response.audioContent === 'string' ? Buffer.from(response.audioContent, 'base64') : response.audioContent;
      }
      total += audio.length;
      if (!audio.length || audio.length % 2 || total > 32 * 1024 * 1024) throw new Error('invalid audio');
      chunks.push(Buffer.from(audio)); progress?.(index);
      continue;
    }
    const voice = segment.spk === 'A' ? process.env.ELEVEN_VOICE_A : process.env.ELEVEN_VOICE_B || process.env.ELEVEN_VOICE_A;
    if (provider === 'eleven' && (!voice || !/^[a-zA-Z0-9_-]{1,100}$/.test(voice))) throw new Error('invalid voice');
    const url = provider === 'openai' ? 'https://api.openai.com/v1/audio/speech' : `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=pcm_24000`;
    const response = await request(url, {
      method: 'POST', headers: { ...(provider === 'openai' ? { authorization: `Bearer ${key}` } : { 'xi-api-key': key }), 'content-type': 'application/json' },
      body: JSON.stringify(provider === 'openai' ? { model: 'tts-1', voice: segment.spk === 'A' ? 'alloy' : 'nova', input: segment.md, response_format: 'pcm' } : { text: segment.md, model_id: process.env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2' }),
      redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('speech failed'); }
    if (!response.body) throw new Error('speech failed');
    const reader = response.body.getReader(), before = total;
    try {
      for (;;) {
        const part = await reader.read(); if (part.done) break;
        total += part.value.length;
        if (total > 32 * 1024 * 1024) throw new Error('audio too large');
        chunks.push(Buffer.from(part.value));
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (total === before || (total - before) % 2) throw new Error('invalid audio');
    progress?.(index);
  }
  }
  } finally { if (client) await client.close(); }
  if (!total) throw new Error('empty audio');
  return await transcode(Buffer.concat(chunks), ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', '-f', 'mp3', 'pipe:1'], 16 * 1024 * 1024);
};

export const start_podcast = (token: string, topic: string, options: { style?: podcast_style; length?: podcast_length; scope?: ArtifactScopeInput } = {}) => {
  const queue = jobs ||= realtime_jobs(), id = queue.create(token, 'podcast');
  if (!id) return null;
  const style = podcast_styles.includes(options.style as podcast_style) ? options.style as podcast_style : 'explainer';
  const length = podcast_lengths.includes(options.length as podcast_length) ? options.length as podcast_length : 'standard';
  void (async () => {
    const provider = process.env.TTS_PROVIDER === 'elevenlabs' ? 'eleven' : process.env.TTS_PROVIDER || 'edge';
    if (provider !== 'openai' && provider !== 'openrouter' && provider !== 'eleven' && provider !== 'google' && provider !== 'voxcpm' && provider !== 'edge' && provider !== 'speechsdk' && provider !== 'gradium') throw new Error('unsupported speech provider');
    const key = provider === 'openai' ? process.env.OPENAI_API_KEY : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : provider === 'eleven' ? process.env.ELEVEN_API_KEY || process.env.ELEVENLABS_API_KEY : provider === 'voxcpm' ? process.env.VOXCPM_API_KEY : '';
    if (provider !== 'google' && provider !== 'edge' && provider !== 'speechsdk' && provider !== 'gradium' && !key) throw new Error('missing credentials');
    const dialect = podcast_tag_dialect(provider);
    const owner = owner_key(token);
    const evidence = await read_generation_evidence(owner, options.scope, topic, 'podcast');
    const prompt = `write a natural educational two-speaker podcast. Return JSON only: title, summary, segments of {spk: A or B, md: spoken text}. Use 8 to 16 alternating segments. Format: ${style.replace('-', ' ')}. ${style_guides[style]} ${length_targets[length]} Keep each segment concise and speakable. ${podcast_tag_prompt(dialect)}`;
    const raw = await study_model(prompt + evidence.promptText, topic, process.env, [], format, undefined, value => { try { script.parse(parse_json_text(value)); return true; } catch { return false; } });
    const parsed = script.parse(parse_json_text(raw));
    const currentDialect = podcast_tag_dialect(provider);
    const data = script.parse({ ...parsed, segments: parsed.segments.map(turn => ({ ...turn, md: clean_podcast_turn(turn.md, currentDialect === dialect ? dialect : 'plain') })) });
    queue.emit(id, { type: 'script', data });
    const progress = (index: number) => queue.emit(id, { type: 'audio_progress', i: index, len: data.segments.length });
    const starts: number[] = [];
    const gradiumOutput: { timings: ReturnType<typeof build_gradium_timings> } = { timings: null };
    const audio = provider === 'speechsdk'
      ? await sdk_audio(data.segments)
      : provider === 'gradium'
        ? await gradium_audio(data.segments, progress, events => { gradiumOutput.timings = build_gradium_timings(data.segments, events); })
        : await synthesize(data.segments, key || '', fetch, progress, provider, undefined, undefined, seconds => starts.push(seconds));
    const timing = gradiumOutput.timings?.starts ?? (starts.length === data.segments.length ? starts : undefined);
    const wordTimings = gradiumOutput.timings?.wordTimings;
    if (provider === 'speechsdk') progress(data.segments.length - 1);
    const { artifact } = save_artifact(owner, {
      kind: 'podcast', payloadId: id, title: data.title, description: data.summary.slice(0, 2000), topic,
      settings: { style, length, ttsProvider: provider }, scope: options.scope
    }, ({ tx, schema }) => {
      if (!save_file_in_tx(tx, 'podcasts', owner, id, audio, { schema })) throw new Error('storage full');
      tx.prepare(`insert into ${schema}.podcast_meta (id, owner, topic, title, summary, style, format_length, script, created) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, owner, topic, data.title, data.summary, style, length, JSON.stringify({ segments: data.segments, starts: timing, wordTimings }), Date.now());
    });
    const file = `/podcast/download/${id}/podcast.mp3`;
    queue.emit(id, { type: 'audio', artifactId: artifact.id, file, filename: 'podcast.mp3', starts: timing, wordTimings });
    void record_event(token, { kind: 'podcast', topic, detail: data.title }, { notebookId: artifact.notebookId, eventId: artifact.id }).catch(() => {});
    queue.emit(id, { type: 'done' });
  })().catch(err => queue.emit(id, { type: 'error', error: err instanceof Error && err.message === 'storage full' ? err.message : 'podcast generation failed' })).finally(() => queue.finish(id)).catch(err => console.error('job persistence failed', err));
  return id;
};
