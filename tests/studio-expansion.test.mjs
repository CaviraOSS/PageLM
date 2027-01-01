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

test('Studio tools are wired through React without the workspace bridge', () => {
  const workspace = 'src/app/(workspace)/workspace';
  for (const route of ['sessions', 'studio', 'transcribe', 'study-companion', 'quiz', 'mindmap', 'podcast', 'exam']) {
    const page = read(`${workspace}/${route}/page.tsx`);
    assert.doesNotMatch(page, /useWorkspaceBridge|usePageModel|_runtime|import WorkspacePage/, route);
    assert.match(page, /useWorkspace/, route);
  }
  const studio = read('src/app/(workspace)/workspace/studio/StudioPage.tsx');
  const mindmap = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  for (const needle of ['studioGroups', 'studioToolSearch', 'studioToolCount', 'data-studio-category']) assert.ok(studio.includes(needle), needle);
  assert.match(studio, /data-studio-tour="" onClick=\{model.openTour\}/);
  assert.match(read(`${workspace}/studio/page.tsx`), /openTour: \(\) => openDialog\('tour'\)/);
  const podcastModel = read(`${workspace}/podcast/usePodcastModel.ts`);
  for (const needle of [
    'explainer', 'deep-dive', 'quick-review', 'exam-prep', 'story', 'debate',
    'short', 'standard', 'long', '/ws/podcast', '/podcast/${encodeURIComponent(id)}',
    '/podcast/download/', 'clipboard.writeText', '-transcript.txt',
  ]) assert.ok(podcastModel.includes(needle), `Podcast model should include ${needle}`);
  const podcast = read('src/app/(workspace)/workspace/podcast/PodcastPage.tsx');
  const player = read('src/app/(workspace)/workspace/podcast/PodcastPlayer.tsx');
  assert.match(podcast, /data-react-podcast/);
  assert.match(podcast, /podcastTranscriptSearch/);
  assert.match(podcast, /podcastLibrarySearch/);
  assert.match(podcast, /model\.generate\(scope\)/);
  assert.match(podcast, /<SourcePicker compact \{\.\.\.picker\}/);
  assert.match(podcast, /model.open\(file.id\)/);
  assert.match(podcast, /model.delete\(file.id\)/);
  assert.match(player, /WaveSurfer.create/);
  assert.match(player, /media:\s*audio/);
  assert.match(player, /audio.playbackRate=rate/);
  assert.match(mindmap, /data-map-copy-outline/);
  assert.match(mindmap, /data-map-download-outline/);
  assert.match(mindmap, /<MarkmapView /);
  const markmap = read(`${workspace}/mindmap/MarkmapView.tsx`);
  assert.match(markmap, /new Markmap\(/);
  assert.match(markmap, /\.destroy\(\)/);
  assert.match(podcastModel, /fetch\('\/podcast',\s*\{\s*method: 'POST',[\s\S]*?body: JSON\.stringify\(\{ topic, style, length, scope \}\)/);
});

test('studio expansion styles cover responsive layouts and podcast artwork', () => {
  const css = read('public/assets/workspace/style.css');
  const studio = read('src/app/(workspace)/workspace/studio/StudioPage.tsx');
  const mindmap = read('src/app/(workspace)/workspace/mindmap/MindmapPage.tsx');
  assert.match(css, /^\/\*! tailwindcss v4/);
  const studioCss = read('styles/workspace/motion/studio.css');
  for (const token of ['studio-toolbar', 'studio-filters', 'studio-hub-grid', 'studio-hub-card', 'studio-hub-icon']) {
    assert.ok(studio.includes(token), token);
  }
  for (const token of ['.st-hub', '.st-tool', '.st-practice-tile', '.am-deck', '.am-heat', '.am-donut', '.sh-progress']) {
    assert.ok(studioCss.includes(token), token);
  }
  assert.match(studio, /<ToolIcon route=\{tool\.route\} icon=\{tool\.icon\}/);
  assert.doesNotMatch(studio, /className="tool-link /);
  assert.match(mindmap, /map-toolbar[^"<]*#tw-sheet-style/);
  assert.match(mindmap, /map-center[^"<]*@media\(max-width:640px\)/);
  const podcastCss = read('public/assets/workspace/areas/podcast.css');
  for (const needle of ['.pod-layout', '.pod-cover-bars', '.pod-format-grid', '.pod-library', '.pod-turn', '.pod-wave', '.pod-play']) assert.ok(podcastCss.includes(needle), needle);
  assert.match(podcastCss, /@media\s*\(min-width:\s*1120px\)/);
  assert.match(podcastCss, /@media\s*\(max-width:\s*600px\)/);
});
