import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

test('podcast API supports formats, lengths and saved episode metadata', () => {
  const backend = read('src/modules/audio/podcast.ts');
  const route = read('src/app/podcast/route.ts');
  const detail = read('src/app/podcast/[id]/route.ts');

  assert.match(backend, /podcast_styles = \['explainer', 'deep-dive', 'quick-review', 'exam-prep', 'story', 'debate'\]/);
  assert.match(backend, /podcast_lengths = \['short', 'standard', 'long'\]/);
  assert.match(backend, /create table if not exists podcast_meta/);
  assert.match(backend, /write a natural educational two-speaker podcast\. Return JSON only/);
  assert.match(backend, /export const podcast_record/);
  assert.match(backend, /delete from podcast_meta/);

  assert.match(route, /style: z\.enum\(podcast_styles\)\.optional\(\)/);
  assert.match(route, /length: z\.enum\(podcast_lengths\)\.optional\(\)/);
  assert.match(route, /length: parsed\.data\.length \|\| 'standard'/);

  assert.match(detail, /export async function GET/);
  assert.match(detail, /get_session\(req\)/);
  assert.match(detail, /z\.uuid\(\)/);
  assert.match(detail, /podcast_record\(session\.token, id\)/);
});

test('studio hub is React-owned and expanded tools remain wired in live.js', () => {
  const live = read('src/app/(workspace)/_runtime/live.js');
  const studio = read('src/app/(workspace)/workspace/studio/StudioPage.tsx');
  for (const needle of ['studioGroups', 'studioToolSearch', 'studioToolCount', 'data-studio-category']) assert.ok(studio.includes(needle), needle);
  assert.match(live, /studioPageModel = /);
  for (const needle of [
    'podcast_styles_ui', 'podcast_lengths_ui', 'data-podcast-rate', 'data-podcast-copy-transcript',
    'data-podcast-download-transcript', 'podcastTranscriptSearch', 'podcastLibrarySearch',
    'data-open-podcast', '/podcast/${encodeURIComponent(id)}',
    'mindmap_outline'
  ]) assert.ok(live.includes(needle), `live.js should include ${needle}`);
  const map = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  assert.match(map, /data-map-copy-outline/);
  assert.match(map, /data-map-download-outline/);
  const post = live.slice(live.indexOf("fetch('/podcast'"), live.indexOf("fetch('/podcast'") + 260);
  assert.match(post, /JSON\.stringify\(\{ topic, style, length \}\)/);
});

test('studio expansion styles cover responsive layouts and podcast artwork', () => {
  const css = read('public/workspace-preview/style.css');
  for (const needle of [
    '.studio-toolbar', '.studio-filters', '.studio-group .tools-list', '.studio-group .tool-link',
    '.podcast-form', '.podcast-options',
    '.podcast-segment.speaker-a', '.podcast-segment.speaker-b', '.podcast-library-row', '.map-toolbar'
  ]) assert.ok(css.includes(needle), `style.css should include ${needle}`);
  assert.match(css, /\.podcast-episode \.audio-art\s*>\s*svg\s*\{[^}]*display:\s*block/);
  assert.match(css, /@media\s*\(max-width:\s*760px\)\s*\{[\s\S]*\.podcast-options\s*\{\s*grid-template-columns:\s*1fr;?\s*\}/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{[\s\S]*\.mindmap \.map-center/);
});
