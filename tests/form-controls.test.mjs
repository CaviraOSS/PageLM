import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('public/assets/workspace/refine.css');

test('the refinement layer loads after every shared stylesheet and only area styles follow it', () => {
  const sheets = [...read('src/app/(workspace)/_components/WorkspaceShell.tsx').matchAll(/assets\/workspace\/([\w/-]+\.css)/g)].map(match => match[1]);
  const refine = sheets.indexOf('refine.css');
  assert.ok(refine > 0);
  assert.ok(sheets.slice(0, refine).every(sheet => !sheet.startsWith('areas/')));
  assert.ok(sheets.slice(refine + 1).every(sheet => sheet.startsWith('areas/')));
});

test('native controls are drawn by PageLM in the workspace and in dialogs', () => {
  assert.match(css, /^\/\*! tailwindcss v4/);
  assert.ok(css.includes('#tw-sheet-refine'));
  assert.match(css, /appearance:\s*none/);
  assert.match(css, /#app|#overlay/);
  assert.match(css, /::file-selector-button/);
  assert.match(css, /::-webkit-calendar-picker-indicator/);
});

test('settings offers a way to replay the workspace tour', () => {
  const overlays = read('src/app/(workspace)/_components/WorkspaceOverlays.tsx');
  assert.match(overlays, /data-action="workspace-tour" onClick=\{\(\) => openDialog\('tour'\)\}/);
  assert.match(overlays, /dialog === 'tour' \? <Tour/);
});
