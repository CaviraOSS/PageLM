import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');

test('studio integration bundle and stylesheet are wired into the workspace page', () => {
  const page = read('src/app/(workspace)/_components/WorkspaceShell.tsx');
  const pkg = JSON.parse(read('package.json'));

  assert.match(page, /href=\{asset_url\("\/assets\/workspace\/vendor\/studio-ui\.css"\)\}/);
  assert.match(page, /id="workspace-studio-ui"[^>]*src=\{asset_url\("\/assets\/workspace\/vendor\/studio-ui\.js"\)\}/);
  assert.match(page, /import\('..\/_runtime\/runtime.generated.js'\)/);
  assert.match(page, /runtime.initializeWorkspace\(\)/);
  assert.equal(pkg.scripts['build:studio'], 'node scripts/build-studio-ui.mjs');
  assert.match(pkg.scripts.build, /npm run build:studio/);
});

test('studio integration source uses all nine selected components', () => {
  const source = read('scripts/studio-ui/index.ts');
  for (const needle of [
    "from '@formkit/auto-animate'",
    "from 'driver.js'",
    "from 'tom-select'",
    "from '@uppy/core'",
    "from '@uppy/xhr-upload'",
    "from '@markmap/parse'",
    "from '@markmap/view'",
    "from 'fullcalendar/all'",
    "from 'fullcalendar/themes/classic'",
    "from 'reveal.js'",
    "from '@zag-js/tabs'",
    'autoAnimate(',
    'driver({',
    'new TomSelect(',
    'new Uppy(',
    'new Markmap(',
    'new Calendar(',
    'new Reveal(',
    'new VanillaMachine(tabs.machine'
  ]) assert.ok(source.includes(needle), `studio-ui source should include ${needle}`);
  const player = read('src/app/(workspace)/workspace/podcast/PodcastPlayer.tsx');
  assert.match(player, /import\('wavesurfer.js'\)/);
  assert.match(player, /WaveSurfer.create\(/);
});

test('studio integration source keeps existing workspaces as fallbacks', () => {
  const source = read('scripts/studio-ui/index.ts');
  assert.match(source, /data-studio-planner/);
  assert.match(source, /data-studio-tour/);
  assert.match(source, /data-studio-present/);
  assert.doesNotMatch(source, /syncPodcast/); // React owns the waveform now.
  assert.match(source, /data-studio-upload-list/);
  assert.match(source, /studio-markmap/);
  assert.match(source, /localStorage|prefers-reduced-motion/);
  assert.match(source, /reduced\(\)/);
});

test('built studio bundle, stylesheet and third-party notices exist', () => {
  const js = join(root, 'public/assets/workspace/vendor/studio-ui.js');
  const css = join(root, 'public/assets/workspace/vendor/studio-ui.css');
  const licenses = join(root, 'public/assets/workspace/vendor/studio-ui.LICENSES.txt');
  assert.equal(existsSync(js), true, 'run npm run build:studio first');
  assert.equal(existsSync(css), true);
  assert.equal(existsSync(licenses), true);
  assert.ok(statSync(js).size > 500000, 'bundle should contain the bundled components');

  const bundle = read('public/assets/workspace/vendor/studio-ui.js');
  for (const marker of ['studio-planner-tabs', 'studio-tour-btn', 'studio-markmap', 'studio-upload', 'studio-reveal']) {
    assert.ok(bundle.includes(marker), `bundle should include ${marker}`);
  }

  const styles = read('public/assets/workspace/vendor/studio-ui.css');
  for (const marker of ['.studio-tour-btn', '.studio-tablist', '.studio-markmap', '.ts-wrapper', '.studio-upload', '.studio-wave', '.studio-reveal']) {
    assert.ok(styles.includes(marker), `stylesheet should include ${marker}`);
  }
  assert.match(styles, /--fc-classic-background:\s*#000[;}]/);

  const notices = read('public/assets/workspace/vendor/studio-ui.LICENSES.txt');
  for (const name of ['@formkit/auto-animate', 'driver.js', 'tom-select', 'wavesurfer.js', '@uppy/core', '@markmap/view', 'fullcalendar', 'reveal.js', '@zag-js/tabs']) {
    assert.ok(notices.includes(name), `notices should list ${name}`);
  }
});
