import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/app/(workspace)/_components/WorkspaceShell.tsx');

test('first-party workspace and embedded styles are built by Tailwind without Preflight', () => {
  const entries = [...app.matchAll(/href=\{asset_url\("\/assets\/workspace\/([\w/-]+\.css)"\)\}/g)]
    .map(([, path]) => path)
    .filter(path => path !== 'fonts.css' && !path.startsWith('vendor/'));
  const ids = { 'style.css': 'style', 'amoled.css': 'amoled', 'refine.css': 'refine', 'areas/studio.css': 'studio', 'areas/notes-planner.css': 'notesplanner', 'areas/smartnotes.css': 'smartnotes', 'areas/practice.css': 'practice', 'areas/podcast.css': 'podcast' };
  const componentSheets = new Set(['areas/notes-react.css', 'areas/study-tools.css', 'areas/react.css']);
  for (const path of entries) {
    const output = read(`public/assets/workspace/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    if (componentSheets.has(path)) assert.match(output, /@layer components\s*\{/, path);
    else {
      assert.match(output, /@layer utilities\s*\{/, path);
      assert.ok(output.includes(`#tw-sheet-${ids[path]}`), path);
    }
  }
  for (const [path, id] of [['lesson-kit.css', 'lessonkit'], ['lesson-frame.css', 'lessonframe']]) {
    const output = read(`public/assets/lessons/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    assert.match(output, /@layer utilities\s*\{/, path);
    assert.ok(output.includes(`#tw-sheet-${id}`), path);
  }
  const sources = readdirSync(new URL('../styles/workspace', import.meta.url), { recursive: true }).filter(path => path.endsWith('.css'));
  for (const path of sources) {
    const source = read(`styles/workspace/${path}`);
    if (path === 'theme.css') assert.match(source, /@theme/);
    else if (path === 'fonts.css') assert.match(source, /@font-face/);
    else if (['motion/react.css', 'motion/notes-react.css', 'motion/study-tools.css', 'motion/task-sources.css', 'motion/ui-kit.css'].includes(path)) {
      assert.match(source, /@layer components/);
      assert.doesNotMatch(source, /@apply\s|tailwindcss\/preflight/);
    } else if (path.startsWith('motion/')) assert.doesNotMatch(source, /(^|\n)\s*[.#[]/);
    else assert.fail(`unexpected handwritten stylesheet: ${path}`);
  }
  assert.doesNotMatch(read('scripts/studio-ui/style.css'), /@apply\s/);
  assert.match(read('scripts/studio-ui/style.css'), /@import "tailwindcss\/utilities\.css" layer\(utilities\);/);
  assert.match(read('public/assets/workspace/vendor/studio-ui.css'), /\.studio-tablist/);
});

test('Sessions and Sources use a scoped black palette while Studio keeps its own palette', () => {
  const css = read('public/assets/workspace/amoled.css');
  const root = read('src/app/(workspace)/_components/tailwind-root.ts');
  assert.match(root, /_#main_\.page-scroll:has\(\.session-stack,_\.sources-shell\)\]:\[--workspace-surface:#000\]/);
  assert.match(root, /_#main_\.page-scroll:has\(\.session-stack,_\.sources-shell\)\]:\[--workspace-control:#000\]/);
  assert.doesNotMatch(css, /:has\(\.sources-shell, \.studio-toolbar\)/);
  assert.match(root, /_#main_\.page-scroll:has\(\.studio-toolbar\)\]:\[--workspace-surface:#060606\]/);
});

test('no standalone HTML templates remain in the public workspace', () => {
  assert.equal(existsSync(new URL('../public/workspace-preview', import.meta.url)), false);
  const files = readdirSync(new URL('../public', import.meta.url), { recursive: true });
  assert.deepEqual(files.filter(path => path.endsWith('.html')), []);
  assert.doesNotMatch(app, /workspace-preview/);
  const lesson = read('src/app/(workspace)/workspace/chat/LessonView.tsx');
  const notes = read('src/app/(workspace)/workspace/smartnotes/NotesStylePicker.tsx');
  assert.doesNotMatch(lesson + notes, /workspace-preview/);
  assert.match(lesson, /\/assets\/lessons\//);
  assert.match(notes, /\/assets\/notes\/style-previews\//);
});

test('session chat suppresses only the material while Studio has color-coded shortcut icons', () => {
  const css = read('public/assets/workspace/amoled.css');
  const react = read('public/assets/workspace/areas/react.css');
  const shell = read('src/app/(workspace)/_components/WorkspaceShell.tsx');
  const root = read('src/app/(workspace)/_components/tailwind-root.ts');
  const overlays = read('src/app/(workspace)/_components/WorkspaceOverlays.tsx');
  const podcast = read('src/app/(workspace)/workspace/podcast/usePodcastModel.ts');
  assert.match(root, /\.workspace-surface:where\(&:where\(\*,#tw-sheet-amoled\)\)\.session-chat_#atmosphere\]:\[visibility:hidden\]/);
  assert.match(root, /_#main_\.page-scroll\]:\[background-color:transparent\]/);
  assert.match(css, /visibility:\s*hidden/);
  assert.match(shell, /const sessionChat = Boolean\(active\)/);
  assert.match(shell, /focus=\{focus \|\| sessionChat\}/);
  assert.match(overlays, /data-route-color=\{color\}/);
  assert.match(overlays, /data-chat-studio-route=\{route\}/);
  assert.match(overlays, /new URLSearchParams\(\{ topic: studioTopic \}\)/);
  assert.match(podcast, /topic/);
  assert.match(react, /\.react-studio-shortcuts \[data-route-color=/);
});

test('settings provider picker renders a filterable catalog and capability-specific controls', () => {
  const providers = read('src/app/(workspace)/_components/ProviderSettings.tsx');
  assert.match(providers, /settingsProviderCatalog|provider-catalog/i);
  assert.match(providers, /setup-provider-filter|Filter providers/i);
  assert.match(providers, /max-height:[0-9]+px/);
  assert.match(providers, /overflow:auto|overflow-y:auto/);
  assert.match(providers, /aria-pressed|aria-selected|aria-checked/);
  assert.match(providers, /TextProvider/);
  assert.match(providers, /SpeechProvider/);
  assert.match(providers, /configured/);
});

test('workspace CSS links are versioned with the generated build digest', () => {
  assert.match(read('src/app/(workspace)/_runtime/assets.generated.ts'), /workspace_asset_version = "[a-f0-9]{16}"/);
  assert.match(app,/path \+ '\?v=' \+ workspace_asset_version/);
  assert.equal([...app.matchAll(/href=\{asset_url\("\/assets\/workspace\//g)].length,13);
});
