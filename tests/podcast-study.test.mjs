import test from 'node:test';
import assert from 'node:assert/strict';
import { activeTurn, episodeTimeline, keypoints, podcastWords, formatTime, turnProgress, studyMarkdown } from '../dist/modules/audio/podcast-study.js';
import { synthesize } from '../dist/modules/audio/podcast.js';

const segments = [
  { spk: 'A', md: '[laughter] Why do leaves change color?' },
  { spk: 'B', md: 'Chlorophyll absorbs light for photosynthesis. Leaves reveal yellow pigments as chlorophyll breaks down.' },
  { spk: 'A', md: 'Cool nights preserve sugars in the leaves. Those sugars can help red pigments develop.' },
  { spk: 'B', md: '[pause] That is why weather matters.' },
];

test('recorded start times take precedence over estimates and select the new turn at a boundary', () => {
  const timeline = episodeTimeline(segments, 40, [0, 5.25, 28.5, 36]);
  assert.deepEqual(timeline, { estimated: false, starts: [0, 5.25, 28.5, 36] });
  assert.equal(activeTurn(timeline.starts, 28.49), 1);
  assert.equal(activeTurn(timeline.starts, 28.5), 2);
  assert.equal(activeTurn(timeline.starts, 40), 3);
  assert.equal(activeTurn([], 0), -1);
  assert.equal(formatTime(3662.9), '1:01:02');
});

test('older episodes and invalid timings get duration-weighted estimates', () => {
  const fallback = episodeTimeline(segments, 40);
  for (const invalid of [[0, 4], [0, 2, 2, 3], [0, 2, 3, 50], [0, 2, NaN, 30]]) {
    assert.deepEqual(episodeTimeline(segments, 40, invalid), fallback);
  }
  assert.equal(fallback.estimated, true);
  assert.equal(fallback.starts[0], 0);
  assert.ok(fallback.starts[2] - fallback.starts[1] > fallback.starts[1]);
  assert.ok(fallback.starts[3] < 40);
  assert.deepEqual(episodeTimeline(segments, Infinity), { estimated: false, starts: [] });
});

test('study keypoints quote the episode in order without adding spoken cues or new facts', () => {
  assert.equal(podcastWords('[laughter] [sigh] Light <break time="1s"/> powers *photosynthesis*. [Na+]'), 'Light powers photosynthesis. [Na+]');
  const points = keypoints(segments);
  assert.equal(points.length, 2);
  assert.deepEqual(points.map(point => point.turn), [1, 2]);
  assert.ok(points.every(({ turn, text, title }) => podcastWords(segments[turn].md).includes(text) && title.length > 0));
  assert.deepEqual(keypoints([]), []);
});

test('turnProgress clamps cleanly within each turn span and studyMarkdown formats timestamps and bookmarks', () => {
  const starts = [0, 10, 30, 45];
  assert.equal(turnProgress(starts, 60, 0, 5), 0.5);
  assert.equal(turnProgress(starts, 60, 1, 20), 0.5);
  assert.equal(turnProgress(starts, 60, 1, 5), 0);
  assert.equal(turnProgress(starts, 60, 1, 35), 1);
  assert.equal(turnProgress(starts, 60, 3, 52.5), 0.5);
  assert.equal(turnProgress([], 60, 0, 5), 0);

  const md = studyMarkdown(
    { title: 'Autumn Leaves', summary: 'Why pigments appear in fall.', segments },
    starts,
    keypoints(segments),
    [{ turn: 2, time: 30, label: 'Cool nights preserve sugars in the leaves.' }],
  );
  assert.match(md, /^# Autumn Leaves/m);
  assert.match(md, /## Keypoints/);
  assert.match(md, /[0:10]/);
  assert.match(md, /## Pinned moments/);
  assert.match(md, /[0:30]/);
});

test('per-turn PCM synthesis captures real starts regardless of script length', async () => {
  const starts = [];
  let index = 0;
  const pcmBytes = [48000, 24000, 96000, 4800];
  const audio = await synthesize(segments, 'synthetic-key', async () => new Response(new Uint8Array(pcmBytes[index++])),
    undefined, 'openai', undefined, undefined, seconds => starts.push(seconds));
  assert.ok(audio.length > 0);
  assert.deepEqual(starts, [0, 1, 1.5, 3.5]);
});
