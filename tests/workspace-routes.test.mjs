import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { workspaceRoutes, workspacePath, workspaceDestination } from '../src/app/(workspace)/_components/routes.ts';

test('every workspace destination has a Next.js page and legacy hashes map to the same route', () => {
  const root = 'src/app/(workspace)';
  assert.ok(existsSync(root+'/page.tsx'));
  assert.ok(existsSync(root+'/layout.tsx'));
  for(const [route, slug] of Object.entries(workspaceRoutes)){
    assert.ok(existsSync(root+'/workspace/'+slug+'/page.tsx'),route);
    assert.equal(workspaceDestination('/workspace/'+slug),route);
    assert.equal(workspaceDestination('/', '#'+route),route);
    assert.equal(workspaceDestination(workspacePath(route)),route);
  }
  assert.ok(existsSync(root+'/workspace/chat/[sessionId]/page.tsx'));
  assert.equal(workspacePath('learn/a%2Fb'),'/workspace/chat/a%2Fb');
  assert.equal(workspaceDestination('/workspace/chat/a%2Fb'),'learn/a%2Fb');
  assert.equal(workspaceDestination('/', '#learn/a%2Fb'),'learn/a%2Fb');
  assert.equal(workspaceDestination('/workspace/invalid'),'learn');
});
test('legacy hashes and canonical navigation both use the Next router without an imperative outlet', () => {
  const provider = readFileSync('src/app/(workspace)/_components/WorkspaceProvider.tsx','utf8');
  const shell = readFileSync('src/app/(workspace)/_components/WorkspaceShell.tsx','utf8');
  assert.match(provider,/router\.push\(path, \{ scroll: false \}\)/);
  assert.match(provider,/router\.replace\(workspacePath\(translated\), \{ scroll: false \}\)/);
  assert.match(provider,/workspaceDestination\(location\.pathname, hash\)/);
  assert.match(shell,/<main id="main"/);
  assert.match(shell,/\{children\}/);
  assert.doesNotMatch(shell,/legacyPage|innerHTML|__pagelmRoutes/);
});
