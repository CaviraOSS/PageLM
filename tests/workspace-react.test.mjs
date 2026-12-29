import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paintMaterial } from '../src/app/(workspace)/_components/material.ts';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');

test('react background retains its original color, texture, intensity and black focus mode', () => {
  const stops = [], fills = [];
  const context = {
    fillStyle: '', fillRect(...rect) { fills.push([this.fillStyle,...rect]); },
    save(){}, restore(){}, translate(){}, scale(){}, beginPath(){}, rect(){}, fill(){},
    createRadialGradient(){ return {addColorStop(...stop){stops.push(stop);}}; }
  };
  const canvas = {width:390,height:844,getContext:()=>context};
  paintMaterial(canvas,'dither',0,0,'blue');
  assert.deepEqual(fills,[['#000',0,0,390,844]]);
  assert.equal(stops.length,0);
  paintMaterial(canvas,'dither',0,.8,'blue');
  assert.equal(stops.length,8);
  assert.match(stops[0][1], /^rgba\(87,131,255,0\.104/);
  stops.length=0;
  paintMaterial(canvas,'glass',0,.8,'violet',true);
  assert.match(stops[0][1], /^rgba\(158,113,240,0\.104/);
  const amoled = read('public/assets/workspace/amoled.css');
  assert.match(amoled, /^\/\*! tailwindcss v4/);
  assert.match(amoled, /#tw-sheet-amoled/);
  assert.match(amoled, /#atmosphere[^{]*\{[^}]*opacity:\s*100%/);
  assert.match(amoled, /\.session-chat #atmosphere\s*\{[^}]*visibility:\s*hidden/);
});

test('React owns migrated navigation and views without legacy HTML replacement', () => {
  const base = read('src/app/(workspace)/_runtime/app.js');
  const live = read('src/app/(workspace)/_runtime/live.js');
  const bridge = read('src/app/(workspace)/_components/useWorkspaceBridge.tsx');
  const shell = read('src/app/(workspace)/_components/WorkspaceShell.tsx');
  for(const host of ['rail','workspaceBar','mobileNav','studyDock','islandStack','islandMobile']){
    assert.ok(shell.includes('id="'+host+'"'),host);
    assert.ok(!base.includes("$('"+host+"').innerHTML"),host);
  }
  assert.doesNotMatch(bridge, /createRoot/);
  assert.match(bridge, /useSyncExternalStore/);
  assert.match(base,/window\.__pagelmWorkspace\.sessions\(/);
  assert.match(base,/window\.__pagelmWorkspace\.studio\(/);
  assert.doesNotMatch(live,/historyList\s*=\s*\(/);
  assert.doesNotMatch(live,/views\.practice\s*=/);
  assert.match(read('src/app/(workspace)/workspace/sessions/SessionsPage.tsx'), /onChange=.*setFilter/);
  assert.match(read('src/app/(workspace)/workspace/studio/StudioPage.tsx'), /onChange=.*setQuery/);
});
