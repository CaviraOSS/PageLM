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
  const mindmap = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  for (const needle of ['studioGroups', 'studioToolSearch', 'studioToolCount', 'data-studio-category']) assert.ok(studio.includes(needle), needle);
  assert.match(live, /studioPageModel = /);
  for (const needle of [
    'podcast_styles_ui', 'podcast_lengths_ui', 'podcast_model', 'generate_podcast',
    'copy_podcast_transcript', 'download_podcast_transcript', 'open_podcast', '/podcast/${encodeURIComponent(id)}',
    'mindmap_outline'
  ]) assert.ok(live.includes(needle), `live.js should include ${needle}`);
  const podcast = read('src/app/(workspace)/workspace/podcast/PodcastPage.tsx');
  const player = read('src/app/(workspace)/workspace/podcast/PodcastPlayer.tsx');
  assert.match(podcast, /data-react-podcast/);
  assert.match(podcast, /podcastTranscriptSearch/);
  assert.match(podcast, /podcastLibrarySearch/);
  assert.match(podcast, /model.generate\(\)/);
  assert.match(podcast, /model.open\(file.id\)/);
  assert.match(podcast, /model.delete\(file.id\)/);
  assert.match(player, /WaveSurfer.create/);
  assert.match(player, /media:\s*audio/);
  assert.match(player, /audio.playbackRate=rate/);
  assert.match(live, /views.podcast = \(\) => ''/);
  const map = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  assert.match(map, /data-map-copy-outline/);
  assert.match(map, /data-map-download-outline/);
  const post = live.slice(live.indexOf("fetch('/podcast'"), live.indexOf("fetch('/podcast'") + 260);
  assert.match(post, /JSON\.stringify\(\{ topic, style, length \}\)/);
});

test('studio expansion styles cover responsive layouts and podcast artwork', () => {
  const css = read('public/assets/workspace/style.css');
  const studio = read('src/app/(workspace)/workspace/studio/StudioPage.tsx');
  const mindmap = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  const runtime = read('src/app/(workspace)/_runtime/app.js') + read('src/app/(workspace)/_runtime/live.js');
  assert.match(css, /^\/\*! tailwindcss v4/);
  for (const token of ['studio-toolbar', 'studio-filters', 'studio-hub-grid', 'studio-hub-card', 'studio-hub-icon']) {
    assert.match(studio, new RegExp(`${token}[^"<]*#tw-sheet-`), token);
  }
  assert.match(studio, /background:color-mix\(in_srgb,var\(--studio-accent\)_12%,#0a0a0a\)/);
  assert.match(studio, /_svg\]:\[stroke:currentColor\]/);
  assert.match(studio, /<ToolIcon route=\{tool.route\} icon=\{tool.icon\}/);
  assert.doesNotMatch(studio, /className="tool-link /);
  assert.match(runtime, /map-toolbar[^"<]*#tw-sheet-style/);
  assert.match(mindmap, /map-center[^"<]*@media\(max-width:640px\)/);
  const podcastCss = read('public/assets/workspace/areas/podcast.css');
  for (const needle of ['.pod-layout', '.pod-cover-bars', '.pod-format-grid', '.pod-library', '.pod-turn', '.pod-wave', '.pod-play']) assert.ok(podcastCss.includes(needle), needle);
  assert.match(podcastCss, /@media\s*\(min-width:\s*1120px\)/);
  assert.match(podcastCss, /@media\s*\(max-width:\s*600px\)/);
});