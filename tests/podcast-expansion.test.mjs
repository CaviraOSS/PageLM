import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  podcast_expression_support,
  podcast_tag_dialect_for,
  prepare_podcast_speech,
} from '../dist/modules/audio/podcast_tags.js';
import {
  formatSrt,
  formatVtt,
  podcastChapters,
  transcriptCues,
} from '../dist/modules/audio/podcast-study.js';
import { resolve_speech_config } from '../dist/modules/audio/podcast_speech.js';
import { podcast_storage, save_podcast_duration } from '../dist/modules/audio/podcast.js';
import {
  add_podcast_note,
  create_playlist,
  delete_podcast_note,
  get_playlist,
  list_podcast_notes,
  list_playlists,
  podcast_rss,
  podcast_transcript,
  update_playlist,
} from '../dist/modules/audio/podcast_expansion.js';

const segments = [
  { spk: 'A', md: '[curious] Why do leaves change color? [pause] Think about autumn.' },
  { spk: 'B', md: '[laugh] Light [emphasis] powers photosynthesis. [Na+] stays scientific.' },
  { spk: 'A', md: 'Cool nights preserve sugars, which helps red pigments develop.' },
  { spk: 'B', md: 'Weather and soil acidity both shape the final color.' },
];

test('model-aware expression cues map to native tags or degrade to plain speech', () => {
  assert.equal(podcast_tag_dialect_for('eleven', 'eleven_v3'), 'eleven');
  assert.equal(podcast_tag_dialect_for('eleven', 'eleven_multilingual_v2'), 'plain');
  assert.equal(podcast_tag_dialect_for('gradium', 'full-duplex-tts'), 'gradium');
  assert.ok(podcast_expression_support('eleven').cues.includes('laugh'));
  assert.equal(podcast_expression_support('plain').cues.includes('laugh'), false);

  assert.equal(prepare_podcast_speech('[curious] [laugh] Hello [pause] there [emphasis] now.', 'eleven'), '[curious] [laughs] Hello , there now.');
  assert.equal(prepare_podcast_speech('[curious] [laugh] Hello [pause] there [emphasis] now.', 'gradium'), '[curious] [laughter] Hello , there now.');
  const plain = prepare_podcast_speech('[curious] [laugh] Hello [pause] there [emphasis] now.', 'plain');
  assert.equal(plain.includes('['), false);
  assert.match(plain, /Hello/);
});

test('SRT, WebVTT and chapter helpers produce timestamped cues', () => {
  const starts = [0, 6, 14, 22];
  const duration = 30;
  const cues = transcriptCues({ segments }, starts, duration);
  assert.equal(cues.length, 4);
  assert.ok(cues[0].start === 0 && cues[1].start === 6);
  const srt = formatSrt({ segments }, starts, duration);
  assert.match(srt, /1\n00:00:00,000 --> 00:00:06,000\nSpeaker A: /);
  const vtt = formatVtt({ segments }, starts, duration);
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /00:00:06\.000 --> 00:00:14\.000/);
  const chapters = podcastChapters(segments);
  assert.ok(chapters.length >= 1);
  assert.ok(chapters.every(chapter => Number.isInteger(chapter.turn) && chapter.title.length > 0));
});

test('per-speaker speech config resolves unified provider voices and language', () => {
  const env = {
    TTS_PROVIDER: 'edge',
    OPENAI_API_KEY: 'openai-key',
    ELEVEN_API_KEY: 'eleven-key',
    ELEVEN_VOICE_A: 'voice-a',
    ELEVEN_VOICE_B: 'voice-b',
    GRADIUM_API_KEY: 'gradium-key',
    GRADIUM_VOICE_A: 'gradium-voice-a',
    GRADIUM_VOICE_B: 'gradium-voice-b',
  };
  const resolved = resolve_speech_config({
    language: 'es',
    hosts: {
      A: { provider: 'eleven', model: 'eleven_v3', voice: 'host-voice-a' },
      B: { provider: 'openai', model: 'gpt-4o-mini-tts', voice: 'nova' },
    },
    expressionTags: true,
  }, env, { requireConfigured: true });
  assert.equal(resolved.language, 'es');
  assert.equal(resolved.speakers.A.provider, 'eleven');
  assert.equal(resolved.speakers.A.voice, 'host-voice-a');
  assert.equal(resolved.speakers.A.dialect, 'eleven');
  assert.equal(resolved.speakers.B.provider, 'openai');
  assert.equal(resolved.speakers.B.voice, 'nova');
  assert.equal(resolved.speakers.B.dialect, 'plain');
  assert.throws(() => resolve_speech_config({ hosts: { A: { provider: 'gradium' }, B: { provider: 'edge' } } }, env, { requireConfigured: true }), /same speech provider/);
});

test('notes, playlists, transcripts and RSS stay owner-scoped and persisted', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-podcast-expansion-'));
  const root = process.cwd();
  process.chdir(dir);
  try {
    mkdirSync(join(dir, 'storage'), { recursive: true });
    const store = podcast_storage();
    const owner = (await import('node:crypto')).createHash('sha256').update('owner-token').digest('hex');
    const other = (await import('node:crypto')).createHash('sha256').update('other-token').digest('hex');
    const id = randomUUID();
    const script = {
      segments,
      starts: [0, 6, 14, 22],
      duration: 30,
    };
    store.prepare('insert into podcasts (id, owner, audio, created) values (?, ?, ?, ?)').run(id, owner, Buffer.from('fake-mp3-bytes'), 1000);
    store.prepare('insert into podcast_meta (id, owner, topic, title, summary, style, format_length, script, created, language, config, updated) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, owner, 'Autumn leaves', 'Autumn <Leaves>', 'Why leaves change & fall.', 'explainer', 'short', JSON.stringify(script), 1000, 'en', null, 1000,
    );

    const note = add_podcast_note('owner-token', id, { kind: 'note', time: 6.5, turn: 1, text: 'Connect to chlorophyll <decay>.' });
    assert.ok(note && note.id);
    assert.equal(list_podcast_notes('owner-token', id).length, 1);
    assert.equal(list_podcast_notes('other-token', id), null);
    assert.equal(add_podcast_note('other-token', id, { time: 0, turn: 0, text: 'hijack' }), null);
    assert.equal(delete_podcast_note('other-token', id, note.id), false);
    assert.equal(delete_podcast_note('owner-token', id, note.id), true);
    assert.equal(list_podcast_notes('owner-token', id).length, 0);

    const playlist = create_playlist('owner-token', 'Exam revision');
    assert.ok(playlist);
    assert.equal(create_playlist('other-token', 'Other').name, 'Other');
    assert.equal(list_playlists('owner-token').length, 1);
    const updated = update_playlist('owner-token', playlist.id, { add: id });
    assert.equal(updated.items.length, 1);
    assert.equal(updated.items[0].podcastId, id);
    assert.equal(update_playlist('other-token', playlist.id, { add: id }), null);
    assert.equal(get_playlist('other-token', playlist.id), null);

    const srt = await podcast_transcript('owner-token', id, 'srt');
    assert.match(srt.body, /Speaker A: /);
    assert.equal(await podcast_transcript('other-token', id, 'srt'), null);
    const vtt = await podcast_transcript('owner-token', id, 'vtt');
    assert.match(vtt.body, /^WEBVTT/);
    const feed = podcast_rss('owner-token', 'https://study.example');
    assert.match(feed, /<rss version="2.0"/);
    assert.match(feed, new RegExp(`/podcast/download/${id}/podcast\\.mp3`));
    assert.match(feed, /Autumn &lt;Leaves&gt;/);
    assert.equal(podcast_rss('other-token', 'https://study.example').includes(id), false);

    save_podcast_duration('owner-token', id, 31);
    assert.equal(JSON.parse(store.prepare('select script from podcast_meta where owner = ? and id = ?').get(owner, id).script).duration, 31);
  } finally {
    process.chdir(root);
    rmSync(dir, { recursive: true, force: true });
  }
});
