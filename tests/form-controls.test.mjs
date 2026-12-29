import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('public/workspace-preview/refine.css');

test('the refinement layer loads after every shared stylesheet and only area styles follow it', () => {
  const sheets = [...read('src/app/(workspace)/_components/WorkspaceShell.tsx').matchAll(/workspace-preview\/([\w/-]+\.css)/g)].map(match => match[1]);
  const refine = sheets.indexOf('refine.css');
  assert.ok(refine > 0);
  assert.ok(sheets.slice(0, refine).every(sheet => !sheet.startsWith('areas/')));
  assert.ok(sheets.slice(refine + 1).every(sheet => sheet.startsWith('areas/')));
});

test('native controls are drawn by PageLM in the workspace and in dialogs', () => {
  const rule = pattern => css.split('}').find(block => pattern.test(block) && /appearance: none/.test(block)) || '';
  for (const pattern of [/input:is\(\[type="checkbox"\], \[type="radio"\]\)/, /select:not\(\[multiple\]\)/]) {
    assert.match(rule(pattern), /:is\(#app, #overlay\)/);
  }
  assert.match(css, /::file-selector-button/);
  assert.match(css, /::-webkit-calendar-picker-indicator/);
});

test('settings offers a way to replay the workspace tour', () => {
  assert.match(read('src/app/(workspace)/_runtime/app.js'), /data-action="workspace-tour"/);
  assert.match(read('scripts/studio-ui/index.ts'), /data-action="workspace-tour"/);
});
