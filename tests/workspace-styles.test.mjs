import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/app/(workspace)/_components/WorkspaceShell.tsx');

test('first-party workspace and embedded styles are built by Tailwind without Preflight', () => {
  const entries = [...app.matchAll(/href="\/assets\/workspace\/([\w/-]+\.css)"/g)]
    .map(([, path]) => path)
    .filter(path => !path.startsWith('vendor/'))
    .concat('lesson-kit.css', 'lesson-frame.css');
  for (const path of entries) {
    const folder = path.startsWith('lesson-') ? 'lessons' : 'workspace';
    const output = read(`public/assets/${folder}/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    const source = read(`styles/workspace/${path}`);
    assert.match(source, path === 'fonts.css' ? /@font-face/ : /@apply\s/, path);
  }
  assert.match(read('scripts/studio-ui/style.css'), /@apply\s/);
  assert.match(read('public/assets/workspace/vendor/studio-ui.css'), /\.studio-tablist/);
});

test('Sessions and Sources use a scoped black palette while Studio keeps its own palette', () => {
  const css = read('public/assets/workspace/amoled.css');
  const scope = css.match(/#main \.page-scroll:has\(\.session-stack, \.sources-shell\)\s*\{([^}]+)\}/)?.[1];
  assert.ok(scope, 'Sessions and Sources need a shared route-local palette');
  assert.match(scope, /--workspace-surface:\s*#000\b/);
  assert.match(scope, /--workspace-control:\s*#000\b/);
  assert.doesNotMatch(css, /:has\(\.sources-shell, \.studio-toolbar\)/);
  assert.match(css, /:has\(\.studio-toolbar\)\s*\{\s*--workspace-surface:\s*#141416\b/);
});

test('no standalone HTML templates remain in the public workspace', () => {
  assert.equal(existsSync(new URL('../public/workspace-preview', import.meta.url)), false);
  const files = readdirSync(new URL('../public', import.meta.url), { recursive: true });
  assert.deepEqual(files.filter(path => path.endsWith('.html')), []);
  assert.doesNotMatch(app, /workspace-preview/);
  const runtime = read('src/app/(workspace)/_runtime/live.js');
  assert.doesNotMatch(runtime, /workspace-preview/);
  assert.match(runtime, /\/assets\/lessons\//);
  assert.match(runtime, /\/assets\/notes\/style-previews\//);
});
