import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

const workspace = 'src/app/(workspace)/workspace';

test('the Studio stylesheet is versioned without a global script or runtime mount', () => {
  const page = read('src/app/(workspace)/_components/WorkspaceShell.tsx');
  const pkg = JSON.parse(read('package.json'));
  assert.match(page, /href=\{asset_url\("\/assets\/workspace\/vendor\/studio-ui\.css"\)\}/);
  assert.doesNotMatch(page, /workspace-studio-ui|runtime\.generated|initializeWorkspace/);
  assert.equal(pkg.scripts['build:studio'], 'node scripts/build-studio-ui.mjs');
  assert.match(pkg.scripts.build, /npm run build:studio/);
});

test('vendor widgets have local React hosts and release resources on unmount', () => {
  const markmap = read(`${workspace}/mindmap/MarkmapView.tsx`);
  assert.match(markmap, /@markmap\/render/);
  assert.match(markmap, /@markmap\/view/);
  assert.match(markmap, /<svg/);
  assert.match(markmap, /markmap\?\.destroy\(/);
  const calendar = read(`${workspace}/planner/PlannerCalendar.tsx`);
  assert.match(calendar, /fullcalendar\/all/);
  assert.match(calendar, /fullcalendar\/themes\/classic/);
  assert.match(calendar, /\.destroy\(/);
  const video = read(`${workspace}/video/VideoPresentation.tsx`);
  assert.match(video, /reveal\.js/);
  assert.match(video, /ref=\{deckRef\}/);
  assert.match(video, /deck\?\.destroy\(/);
  const player = read(`${workspace}/podcast/PodcastPlayer.tsx`);
  assert.match(player, /import\('wavesurfer.js'\)/);
  assert.match(player, /WaveSurfer.create\(/);
  assert.match(player, /\.destroy\(/);
});

test('React owns the Tour, upload queue and keyboard tab interactions', () => {
  const studio = read(`${workspace}/studio/StudioPage.tsx`);
  const overlays = read('src/app/(workspace)/_components/WorkspaceOverlays.tsx');
  const planner = read(`${workspace}/planner/PlannerTabs.tsx`);
  const upload = read(`${workspace}/sources/UploadQueue.tsx`);
  assert.match(studio, /data-studio-tour=.*onClick=\{model.openTour\}/);
  assert.match(overlays, /Skip tour/);
  assert.match(overlays, /localStorage/);
  assert.match(planner, /role="tablist"/);
  assert.match(planner, /ArrowLeft|ArrowRight/);
  assert.match(upload, /onDrop|onChange|abort/);
  assert.doesNotMatch(studio + overlays + planner + upload, /MutationObserver|\.innerHTML\s*=/);
});

test('the built widget stylesheet and third-party notices remain available', () => {
  const js = join(root, 'public/assets/workspace/vendor/studio-ui.js');
  const css = join(root, 'public/assets/workspace/vendor/studio-ui.css');
  const licenses = join(root, 'public/assets/workspace/vendor/studio-ui.LICENSES.txt');
  assert.equal(existsSync(js), false);
  assert.equal(existsSync(css), true, 'run npm run build:studio first');
  assert.equal(existsSync(licenses), true);
  assert.ok(statSync(css).size > 10000);
  const styles = read('public/assets/workspace/vendor/studio-ui.css');
  for (const marker of ['.studio-tour-btn', '.studio-tablist', '.studio-markmap', '.studio-upload', '.studio-wave', '.studio-reveal']) {
    assert.ok(styles.includes(marker), `stylesheet should include ${marker}`);
  }
  assert.match(styles, /--fc-classic-background:\s*#000[;}]/);
  const notices = read('public/assets/workspace/vendor/studio-ui.LICENSES.txt');
  for (const name of ['@formkit/auto-animate', 'driver.js', 'tom-select', 'wavesurfer.js', '@uppy/core', '@markmap/view', 'fullcalendar', 'reveal.js', '@zag-js/tabs']) {
    assert.ok(notices.includes(name), `notices should list ${name}`);
  }
});
