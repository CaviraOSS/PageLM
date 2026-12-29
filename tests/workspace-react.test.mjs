import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paintMaterial } from '../src/app/workspace/material.ts';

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
  assert.match(read('styles/workspace/amoled.css'), /#atmosphere\s*\{\s*@apply opacity-100/);
});

test('React owns migrated navigation and views without legacy HTML replacement', () => {
  const base = read('public/workspace-preview/app.js');
  const live = read('public/workspace-preview/live.js');
  const bridge = read('src/app/workspace/useWorkspaceBridge.tsx');
  for(const host of ['rail','workspaceBar','mobileNav','studyDock','islandStack','islandMobile']){
    assert.ok(bridge.includes("root('"+host+"').render("),host);
    assert.ok(!base.includes("$('"+host+"').innerHTML"),host);
  }
  assert.match(base,/window\.__pagelmWorkspace\.sessions\(/);
  assert.match(base,/window\.__pagelmWorkspace\.studio\(/);
  assert.doesNotMatch(live,/historyList\s*=\s*\(/);
  assert.doesNotMatch(live,/views\.practice\s*=/);
  assert.match(read('src/app/workspace/SessionsPage.tsx'), /onChange=.*setFilter/);
  assert.match(read('src/app/workspace/StudioPage.tsx'), /onChange=.*setQuery/);
});
