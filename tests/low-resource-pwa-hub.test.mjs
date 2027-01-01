import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

import manifest from '../src/app/manifest.ts';
import {
  studioLabRoutes,
  workspaceRoutes,
  workspacePath,
  workspaceDestination,
} from '../src/app/(workspace)/_components/routes.ts';
import {
  fuzzySearchSync,
  computeTextDiffSync,
  sortItemsSync,
} from '../src/app/(workspace)/_components/client-compute.ts';
import { computeVirtualWindow } from '../src/app/(workspace)/_components/virtual-window.ts';

const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const REQUIRED_NEW_ROUTES = [
  'slides',
  'simulations',
  'whiteboard',
  'concept-atlas',
  'assignments',
  'courses',
  'viva',
  'math-lab',
  'answer-evaluator',
  'code-lab',
  'infographics',
  'collab',
];

test('Central Studio Hub, routes.ts, Navigation, Ctrl+K Search, deep-links, and Notebook Connected-Loop are wired', async () => {
  const deepLink = await import('../dist/modules/platform/deep-link.js');
  const studioSource = read('src/app/(workspace)/workspace/studio/StudioPage.tsx');
  const overlaysSource = read('src/app/(workspace)/_components/WorkspaceOverlays.tsx');
  const navSource = read('src/app/(workspace)/_components/Navigation.tsx');
  const notebookSource = read('src/app/(workspace)/workspace/notebooks/NotebookDetailPage.tsx');

  for (const route of REQUIRED_NEW_ROUTES) {
    assert.equal(studioLabRoutes[route], route, `studioLabRoutes missing ${route}`);
    assert.equal(workspaceRoutes[route], route, `workspaceRoutes missing ${route}`);
    assert.equal(workspacePath(route), `/workspace/${route}`);
    assert.equal(workspaceDestination(`/workspace/${route}`), route);
    assert.ok(existsSync(join(root, `src/app/(workspace)/workspace/${route}/page.tsx`)), `missing page.tsx for ${route}`);
    assert.ok(studioSource.includes(`route: '${route}'`), `StudioPage missing tool card for ${route}`);
    assert.ok(overlaysSource.includes(`${route.includes('-') ? `'${route}'` : route}:`), `WorkspaceOverlays routeLabels missing ${route}`);
    const parsed = deepLink.parseDeepLink(`pagelm://workspace/${route}`);
    assert.equal(parsed.valid, true, `deep link rejected ${route}`);
    assert.equal(parsed.target.path, `/workspace/${route}`);
  }

  assert.equal(workspacePath('/workspace/collab'), '/workspace/collab');
  assert.match(navSource, /route:\s*'collab'/);
  assert.match(notebookSource, /ConnectedLearningNextStepPanel/);
  assert.match(notebookSource, /\/api\/v1\/studios\/connected-loop/);
  assert.match(notebookSource, /action:\s*'accept-plan'/);
  assert.match(notebookSource, /action:\s*'reject-plan'/);
  assert.match(notebookSource, /data-launch-next-activity/);
});

test('Tauri 2 NativeShellBridge wires window controls, deep links, tray/shortcuts, drag-drop, external link guard, share & notifications', () => {
  const shell = read('src/app/(workspace)/_components/WorkspaceShell.tsx');
  const bridge = read('src/app/(workspace)/_components/NativeShellBridge.tsx');

  assert.match(shell, /<NativeShellBridge/);
  assert.match(shell, /<LowResourceController \/>/);
  assert.match(shell, /<PwaRuntimeController \/>/);

  for (const token of [
    'platform.window.controls',
    'platform.window.dragRegionProps',
    'PLATFORM_EVENTS.deepLink',
    'platform_pending_deep_link',
    'platform.tray',
    'platform.shortcuts',
    'platform.files',
    'subscribeDragDrop',
    'platform.externalLinks.validate',
    'platform.externalLinks.open',
    'platform.share.share',
    'platform.notifications.notify',
    'data-native-titlebar',
    'data-platform-badge',
  ]) {
    assert.ok(bridge.includes(token), `NativeShellBridge missing ${token}`);
  }
});

test('Low-Resource Stack: next/dynamic code splitting, VirtualList windowing math, Web Worker compute parity, and memory telemetry', () => {
  const dynamicRoutes = [
    'sources', 'sessions', 'studio', 'smartnotes', 'podcast', 'mindmap', 'video',
    'simulations', 'slides', 'infographics', 'whiteboard', 'viva', 'math-lab',
    'code-lab', 'answer-evaluator', 'assignments', 'courses', 'concept-atlas',
    'exam', 'planner', 'collab',
  ];
  for (const slug of dynamicRoutes) {
    const page = read(`src/app/(workspace)/workspace/${slug}/page.tsx`);
    assert.match(page, /from 'next\/dynamic'/, `${slug}/page.tsx should use next/dynamic`);
    assert.match(page, /WorkspaceRouteSkeleton/, `${slug}/page.tsx should render AMOLED WorkspaceRouteSkeleton`);
  }

  const chatPage = read('src/app/(workspace)/workspace/chat/ChatPage.tsx');
  const chatArtifact = read('src/app/(workspace)/workspace/chat/ChatArtifact.tsx');
  assert.match(chatPage, /import\('.\/CanvasPane'\)/);
  assert.match(chatPage, /import\('.\/VoiceTutorPanel'\)/);
  assert.match(chatPage, /<VirtualList/);
  assert.match(chatArtifact, /import\('.\/DiagramView'\)/);
  assert.match(chatArtifact, /import\('.\/WidgetView'\)/);

  for (const virtualizedFile of [
    'src/app/(workspace)/workspace/sources/SourcesPage.tsx',
    'src/app/(workspace)/workspace/sessions/SessionsPage.tsx',
    'src/app/(workspace)/_components/SavedArtifactsPanel.tsx',
    'src/app/(workspace)/workspace/chat/ChatPage.tsx',
  ]) {
    assert.match(read(virtualizedFile), /VirtualList/, `${virtualizedFile} should use VirtualList`);
  }

  // Verify VirtualList windowing calculation invariants across 5,000 items
  const win = computeVirtualWindow({
    count: 5000,
    estimateSize: 60,
    scrollOffset: 60000,
    viewportHeight: 600,
    overscan: 4,
  });
  assert.equal(win.totalHeight, 300000);
  assert.equal(win.startIndex, 996);
  assert.equal(win.endIndex, 1014);
  const renderedCount = win.endIndex - win.startIndex + 1;
  assert.ok(renderedCount < 30, 'VirtualList should mount <30 rows out of 5,000');
  assert.equal(win.topSpacer + renderedCount * 60 + win.bottomSpacer, win.totalHeight);

  // Verify Web Worker off-thread fuzzySearch, textDiff, and sortItems match TS sync fallback
  const workerSource = read('public/workers/client-compute.worker.js');
  const posted = [];
  const sandbox = { self: { postMessage: (msg) => posted.push(JSON.parse(JSON.stringify(msg))) }, Intl };
  vm.runInNewContext(workerSource, sandbox);
  assert.equal(typeof sandbox.self.onmessage, 'function');

  const candidates = [
    { id: 'slides', text: 'Slide Studio', secondary: 'PowerPoint PPTX deck' },
    { id: 'math', text: 'Math Lab', secondary: 'Symbolic calculus matrix solver' },
    { id: 'viva', text: 'Viva Studio', secondary: 'Oral exam Socratic defense' },
  ];
  sandbox.self.onmessage({ data: { id: 1, op: 'fuzzySearch', payload: { items: candidates, query: 'pptx', limit: 5 } } });
  const syncFuzzy = fuzzySearchSync(candidates, 'pptx', 5);
  assert.equal(posted[0].ok, true);
  assert.equal(posted[0].result[0].id, 'slides');
  assert.deepEqual(posted[0].result, syncFuzzy);

  sandbox.self.onmessage({ data: { id: 2, op: 'textDiff', payload: { before: 'alpha\nbeta\ngamma', after: 'alpha\nbeta2\ngamma\ndelta' } } });
  const syncDiff = computeTextDiffSync('alpha\nbeta\ngamma', 'alpha\nbeta2\ngamma\ndelta');
  assert.equal(posted[1].ok, true);
  assert.deepEqual(posted[1].result, syncDiff);
  assert.equal(syncDiff.added, 2);
  assert.equal(syncDiff.removed, 1);
  assert.equal(syncDiff.unchanged, 2);

  const sortInput = [{ id: 'b', sortKey: 20 }, { id: 'a', sortKey: 5 }, { id: 'c', sortKey: 12 }];
  sandbox.self.onmessage({ data: { id: 3, op: 'sortItems', payload: { items: sortInput, mode: 'number', direction: 'asc' } } });
  assert.deepEqual(posted[2].result, sortItemsSync(sortInput, { mode: 'number', direction: 'asc' }));
  assert.deepEqual(posted[2].result.map((x) => x.id), ['a', 'c', 'b']);

  const lowRes = read('src/app/(workspace)/_components/LowResourceController.tsx');
  assert.match(lowRes, /data-page-hidden/);
  assert.match(lowRes, /data-low-resource/);
  assert.match(lowRes, /getMemoryTelemetry/);
  assert.match(lowRes, /\/api\/v1\/platform\/runtime/);
});

test('Optional PWA Support: pure-black AMOLED manifest, valid icons/shortcuts, and scoped Service Worker API/stream non-interception', async () => {
  const data = manifest();
  assert.equal(data.name, 'PageLM');
  assert.equal(data.display, 'standalone');
  assert.equal(data.background_color, '#000000');
  assert.equal(data.theme_color, '#000000');
  assert.ok(Array.isArray(data.icons) && data.icons.length >= 3);
  for (const icon of data.icons) {
    assert.ok(existsSync(join(root, 'public', icon.src)), `missing manifest icon ${icon.src}`);
  }
  const shortcutNames = (data.shortcuts ?? []).map((s) => s.name);
  for (const expected of ['New Chat', 'Studio', 'Sources', 'Flashcards']) {
    assert.ok(shortcutNames.includes(expected), `manifest missing shortcut ${expected}`);
  }

  const pwaBanner = read('src/app/(workspace)/_components/PwaInstallBanner.tsx');
  assert.match(pwaBanner, /beforeinstallprompt/);
  assert.match(pwaBanner, /Install App \(PWA\)/);

  // Execute public/sw.js in an isolated Service Worker VM harness and verify fetch interception policy
  const swSource = read('public/sw.js');
  const handlers = new Map();
  const cacheMap = new Map();
  const mockCaches = {
    async open(name) {
      if (!cacheMap.has(name)) cacheMap.set(name, new Map());
      const store = cacheMap.get(name);
      return {
        async match(req) {
          const key = typeof req === 'string' ? req : req.url;
          return store.get(key) ?? null;
        },
        async put(req, res) {
          const key = typeof req === 'string' ? req : req.url;
          store.set(key, res);
        },
        async add() {},
      };
    },
    async keys() { return [...cacheMap.keys()]; },
    async delete(k) { return cacheMap.delete(k); },
  };

  let networkOnline = true;
  const sandbox = {
    URL,
    Headers,
    Request,
    Response,
    Promise,
    caches: mockCaches,
    fetch: async (req) => {
      if (!networkOnline) throw new Error('offline');
      return new Response('ok', { status: 200, headers: { 'content-type': 'text/css' } });
    },
    self: {
      location: { origin: 'https://pagelm.app' },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
      addEventListener: (type, fn) => handlers.set(type, fn),
    },
  };
  vm.runInNewContext(swSource, sandbox);
  const fetchHandler = handlers.get('fetch');
  assert.equal(typeof fetchHandler, 'function');

  function dispatchFetch(url, init = {}, mode = 'cors') {
    let responded = null;
    const headers = new Headers(init.headers || {});
    const request = {
      url,
      method: init.method || 'GET',
      mode,
      headers,
    };
    fetchHandler({
      request,
      respondWith(promise) { responded = promise; },
    });
    return responded;
  }

  // Must NEVER intercept authenticated APIs, chat, WebSockets, SSE streams, RSC fetches, or non-GET requests
  for (const [url, init, mode] of [
    ['https://pagelm.app/api/v1/studios/connected-loop', {}, 'cors'],
    ['https://pagelm.app/api/v1/platform/runtime', {}, 'cors'],
    ['https://pagelm.app/chat', {}, 'cors'],
    ['https://pagelm.app/chat/chain', { method: 'POST' }, 'cors'],
    ['https://pagelm.app/chats/123', {}, 'cors'],
    ['https://pagelm.app/ws/chat?jobId=1', { headers: { upgrade: 'websocket' } }, 'websocket'],
    ['https://pagelm.app/workspace/studio?_rsc=abc', { headers: { rsc: '1' } }, 'cors'],
    ['https://pagelm.app/podcast/stream', { headers: { accept: 'text/event-stream' } }, 'cors'],
    ['https://pagelm.app/podcast/audio.mp3', { headers: { range: 'bytes=0-1024' } }, 'cors'],
    ['https://external.example/asset.js', {}, 'cors'],
  ]) {
    assert.equal(dispatchFetch(url, init, mode), null, `SW must NOT intercept ${url}`);
  }

  // Static shell assets ARE intercepted & cached
  const staticResp = await dispatchFetch('https://pagelm.app/_next/static/chunks/app.js');
  assert.ok(staticResp, 'SW should cache /_next/static/*');
  assert.equal(staticResp.status, 200);

  // Offline navigation returns pure-black #000000 fallback HTML
  networkOnline = false;
  const offlineNav = await dispatchFetch('https://pagelm.app/workspace/slides', {}, 'navigate');
  assert.ok(offlineNav, 'SW should provide offline navigation fallback');
  const html = await offlineNav.text();
  assert.match(html, /#000000/);
  assert.match(html, /PageLM is offline/);
});
