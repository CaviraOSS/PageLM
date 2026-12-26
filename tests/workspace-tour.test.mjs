import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldStartTour } from '../scripts/studio-ui/tour-policy.mjs';

test('the tour waits for workspace and provider setup and runs only once', () => {
  assert.equal(shouldStartTour({ ready: false, setupOpen: false, seen: false }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: true, seen: false }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: false, seen: true }), false);
  assert.equal(shouldStartTour({ ready: true, setupOpen: false, seen: false }), true);
});
