import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldStartTour } from '../scripts/studio-ui/tour-policy.mjs';

test('the tour waits for workspace and provider setup and runs only once', () => {
  assert.equal(shouldStartTour({ ready: false, setupOpen: false, seen: false }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: true, seen: false }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: false, seen: true }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: false, seen: false }), true);
});

test('the React tour shares the persistent seen state and has keyboard dismissal', () => {
  const overlays = readFileSync(new URL('../src/app/(workspace)/_components/WorkspaceOverlays.tsx', import.meta.url), 'utf8');
  assert.match(overlays, /pagelm\.workspace-tour\.v1/);
  assert.match(overlays, /localStorage\.getItem\(tourKey\) === 'done'/);
  assert.match(overlays, /shouldStartTour\(\{ ready, setupOpen: setupRequired, seen \}\)/);
  assert.match(overlays, /<MorphingModal/);
  assert.match(overlays, /viewId=\{dialog === 'search' \? null : dialog\}/);
  assert.match(overlays, /onClose=\{closeDialog\}/);
  assert.match(overlays, /onClick=\{closeDialog\}>Skip tour/);
});
