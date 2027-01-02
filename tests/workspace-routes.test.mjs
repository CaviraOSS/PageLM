import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  workspaceRoutes,
  workspacePath,
  workspaceDestination,
  STUDIO_SOURCE_WORKFLOWS,
  MAX_STUDIO_SCOPE_SOURCES,
  buildStudioScopeQuery,
  parseStudioScopeQuery,
  parseNotebookTab,
} from '../src/app/(workspace)/_components/routes.ts';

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

test('connected Studio source workflows preserve ordered UUID selections and reject malformed or orphan scopes', () => {
  assert.deepEqual(
    STUDIO_SOURCE_WORKFLOWS.map(item => [item.route, item.kind, workspacePath(item.route)]),
    [
      ['notes', 'smartnotes', '/workspace/smartnotes'],
      ['mindmap', 'mindmap', '/workspace/mindmap'],
      ['cards', 'flashcards', '/workspace/flashcards'],
    ],
  );
  assert.equal(MAX_STUDIO_SCOPE_SOURCES, 8);

  const nb = '11111111-1111-4111-8111-111111111111';
  const s1 = '22222222-2222-4222-8222-222222222222';
  const s2 = '33333333-3333-4333-8333-333333333333';

  assert.deepEqual(parseStudioScopeQuery(''), {
    notebookId: undefined,
    sourceIds: [],
    invalidNotebook: false,
    orphanSources: false,
    droppedSources: 0,
    hasScopeParams: false,
  });
  assert.deepEqual(parseStudioScopeQuery('?topic=Thermodynamics'), {
    notebookId: undefined,
    sourceIds: [],
    invalidNotebook: false,
    orphanSources: false,
    droppedSources: 0,
    hasScopeParams: false,
  });

  const query = buildStudioScopeQuery({ notebookId: nb, sourceIds: [s2, s1, s2] });
  assert.equal(query.get('notebook'), nb);
  assert.equal(query.get('sources'), `${s2},${s1}`);
  assert.deepEqual(parseStudioScopeQuery(query), {
    notebookId: nb,
    sourceIds: [s2, s1],
    invalidNotebook: false,
    orphanSources: false,
    droppedSources: 0,
    hasScopeParams: true,
  });

  // Orphan sources without a notebook must never preselect into an unrelated active notebook
  assert.deepEqual(parseStudioScopeQuery(`?sources=${s1},${s2}`), {
    notebookId: undefined,
    sourceIds: [],
    invalidNotebook: false,
    orphanSources: true,
    droppedSources: 2,
    hasScopeParams: true,
  });

  // Malformed notebook ID rejects both notebook and attached source IDs
  assert.deepEqual(parseStudioScopeQuery(`?notebook=not-a-uuid&sources=${s1}`), {
    notebookId: undefined,
    sourceIds: [],
    invalidNotebook: true,
    orphanSources: false,
    droppedSources: 1,
    hasScopeParams: true,
  });
  assert.equal(buildStudioScopeQuery({ notebookId: 'not-a-uuid', sourceIds: [s1] }).toString(), '');

  // Caps at 8 unique valid sources and counts malformed or excess tokens as dropped
  const nineIds = Array.from({ length: 9 }, (_, i) => `44444444-4444-4444-8444-44444444440${i}`);
  const noisy = parseStudioScopeQuery(`?notebook=${nb}&sources=bad-id,${nineIds.join(',')},<script>`);
  assert.equal(noisy.notebookId, nb);
  assert.deepEqual(noisy.sourceIds, nineIds.slice(0, 8));
  assert.equal(noisy.droppedSources, 3);
  assert.equal(noisy.invalidNotebook, false);
  assert.equal(noisy.orphanSources, false);

  assert.equal(parseNotebookTab('?tab=sources'), 'sources');
  assert.equal(parseNotebookTab('?tab=artifacts'), 'artifacts');
  assert.equal(parseNotebookTab('?tab=progress'), 'progress');
  assert.equal(parseNotebookTab('?tab=chats'), 'chats');
  assert.equal(parseNotebookTab('?tab=unknown'), null);
  assert.equal(parseNotebookTab(''), null);
});
