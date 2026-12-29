import test from 'node:test';
import assert from 'node:assert/strict';
import { podcast_tag_dialect, podcast_tag_prompt, clean_podcast_turn } from '../dist/modules/audio/podcast_tags.js';
import { synthesize } from '../dist/modules/audio/podcast.js';
import { tts_settings } from '../dist/modules/audio/tts_settings.js';

test('only documented expressive models get audio tags', () => {
  assert.equal(podcast_tag_dialect('gradium', {}), 'gradium');
  for (const model of ['eleven_v3', 'eleven_v4', 'eleven_v4_turbo']) assert.equal(podcast_tag_dialect('eleven', {ELEVEN_TTS_MODEL:model}), 'eleven');
  assert.equal(podcast_tag_dialect('elevenlabs', {ELEVEN_TTS_MODEL:'eleven_multilingual_v2'}), 'plain');
  assert.equal(podcast_tag_dialect('openrouter', {OPENROUTER_TTS_MODEL:'elevenlabs/eleven-v3'}), 'eleven');
  assert.equal(podcast_tag_dialect('speechsdk', {SPEECH_SDK_MODEL:'elevenlabs/eleven_v3'}), 'eleven');
  assert.equal(podcast_tag_dialect('speechsdk', {SPEECH_SDK_MODEL:'fish-audio/s2-pro'}), 'fish');
  for (const provider of ['openai','google','edge','voxcpm','speechsdk','openrouter']) assert.equal(podcast_tag_dialect(provider, {}), 'plain');
  assert.match(podcast_tag_prompt('gradium'), /\[laughter\]/);
  assert.match(podcast_tag_prompt('eleven'), /\[laughs\]/);
  assert.doesNotMatch(podcast_tag_prompt('plain'), /\[laughs\]/);
});
test('invalid, excessive, and mismatched cues never reach synthesis', () => {
  assert.equal(clean_podcast_turn('[laughter] Nice! [laughs] [laughter:2] [dramatic] [sigh] Now listen.', 'gradium'), '[laughter] Nice! [dramatic] Now listen.');
  assert.equal(clean_podcast_turn('[laughs] Great example. [laughter] [whispers] Notice this.', 'eleven'), '[laughs] Great example. [whispers] Notice this.');
  assert.equal(clean_podcast_turn('[laughs] Water is H2O. [Na+] is sodium. [1, 2] is a list.', 'plain'), 'Water is H2O. [Na+] is sodium. [1, 2] is a list.');
  assert.equal(clean_podcast_turn('[laughs]', 'eleven'), '');
  assert.equal(clean_podcast_turn('[laughs] <break time="3s"/> Hello', 'plain'), 'Hello');
});
test('public settings advertise capability without exposing credentials', () => {
  const settings = tts_settings({TTS_PROVIDER:'eleven', ELEVEN_TTS_MODEL:'eleven_v3', ELEVEN_API_KEY:'secret-key'});
  assert.equal(settings.providers.find(p=>p.id==='eleven').expressiveTags,true);
  assert.equal(settings.providers.find(p=>p.id==='edge').expressiveTags,false);
  assert.ok(!JSON.stringify(settings).includes('secret-key'));
});

test('ElevenLabs requests preserve only supported model cues', async () => {
  const original = { model: process.env.ELEVEN_TTS_MODEL, voice: process.env.ELEVEN_VOICE_A };
  process.env.ELEVEN_VOICE_A = 'test-voice';
  try {
    for (const [model, expected] of [['eleven_v3', '[laughs] This is interesting.'], ['eleven_multilingual_v2', 'This is interesting.']]) {
      process.env.ELEVEN_TTS_MODEL = model;
      let sent;
      await assert.rejects(synthesize([{spk:'A', md:'[laughs] [laughter] This is interesting.'}], 'test-key', async (_url, options) => {
        sent = JSON.parse(options.body);
        return new Response(null, { status: 400 });
      }, undefined, 'eleven'), /speech failed/);
      assert.deepEqual(sent, {text:expected,model_id:model});
    }
  } finally {
    for (const [key,value] of [['ELEVEN_TTS_MODEL',original.model],['ELEVEN_VOICE_A',original.voice]]) {
      if (value === undefined) delete process.env[key]; else process.env[key]=value;
    }
  }
});
