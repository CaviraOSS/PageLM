// PageLM Scoped PWA Service Worker
// Caches static shell assets (/_next/static/*, workspace CSS/fonts, icons, workers)
// and provides an offline navigation fallback while NEVER intercepting or caching
// authenticated /api/*, /chat*, WebSocket (/ws/*), SSE, or backend data routes.

const SW_VERSION = 'v1';
const STATIC_CACHE = 'pagelm-static-' + SW_VERSION;
const SHELL_CACHE = 'pagelm-shell-' + SW_VERSION;

const PRECACHE_URLS = [
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/workers/client-compute.worker.js',
];

// Top-level backend routes in PageLM that serve JSON/streams (never cache or intercept).
const NEVER_INTERCEPT_PREFIXES = [
  '/api/',
  '/chat',
  '/chats',
  '/ws/',
  '/sessions',
  '/planner',
  '/smartnotes',
  '/flashcards',
  '/quiz',
  '/mindmap',
  '/podcast',
  '/report',
  '/video',
  '/exam',
  '/debate',
  '/tasks',
  '/memory',
  '/models',
  '/transcribe',
  '/learning',
  '/study-companion',
  '/_next/webpack-hmr',
  '/_next/data/',
];

const STATIC_ASSET_PREFIXES = [
  '/_next/static/',
  '/assets/workspace/',
  '/assets/lessons/',
  '/icons/',
  '/provider-logos/',
  '/workers/',
];

const OFFLINE_SHELL_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#000000" />
  <title>PageLM — Offline</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100dvh; display: grid; place-items: center;
      background: #000000; color: #eceef4;
      font: 14px/1.55 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 24px;
    }
    main {
      max-width: 420px; width: 100%; padding: 24px;
      background: #08090d; border: 1px solid #1b1f2c; border-radius: 14px;
    }
    h1 { margin: 0 0 8px; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
    p { margin: 0 0 18px; color: #9ea3b2; font-size: 13.5px; }
    button {
      appearance: none; border: 1px solid #354160; background: #141a29;
      color: #dce5ff; border-radius: 9px; padding: 9px 15px; font: inherit;
      font-weight: 550; cursor: pointer;
    }
    button:hover { border-color: #5b70a0; }
  </style>
</head>
<body>
  <main>
    <h1>PageLM is offline</h1>
    <p>Live AI chat, notebook sync, and authenticated study data stay uncached for your privacy. Reconnect to resume your workspace.</p>
    <button type="button" onclick="location.reload()">Try reconnecting</button>
  </main>
</body>
</html>`;

function isBypassedPath(pathname) {
  for (let i = 0; i < NEVER_INTERCEPT_PREFIXES.length; i++) {
    const prefix = NEVER_INTERCEPT_PREFIXES[i];
    if (prefix.endsWith('/')) {
      if (pathname.startsWith(prefix)) return true;
    } else if (pathname === prefix || pathname.startsWith(prefix + '/')) {
      return true;
    }
  }
  return false;
}

function isStaticShellAsset(pathname) {
  if (pathname === '/favicon.ico' || pathname === '/manifest.webmanifest') return true;
  for (let i = 0; i < STATIC_ASSET_PREFIXES.length; i++) {
    if (pathname.startsWith(STATIC_ASSET_PREFIXES[i])) return true;
  }
  return /\.(?:woff2?|ttf|otf|png|svg|ico|webp)$/i.test(pathname) && !isBypassedPath(pathname);
}

function isShellNavigation(request, pathname) {
  if (request.mode !== 'navigate') return false;
  if (pathname === '/') return true;
  return pathname === '/workspace' || pathname.startsWith('/workspace/');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(new Request(url, { cache: 'reload' })))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('pagelm-') && key !== STATIC_CACHE && key !== SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith('pagelm-')).map((key) => caches.delete(key))),
      ),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin, WebSocket, streaming, range, or Next RSC data fetches.
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/event-stream')) return;
  if (request.headers.has('range') || request.headers.has('upgrade')) return;
  if (request.headers.has('rsc') || request.headers.has('next-router-state-tree')) return;
  if (url.searchParams.has('_rsc')) return;
  if (isBypassedPath(url.pathname)) return;

  if (isStaticShellAsset(url.pathname)) {
    const immutable = url.pathname.startsWith('/_next/static/') || url.searchParams.has('v');
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached && immutable) return cached;
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const cc = response.headers.get('cache-control') || '';
              if (!cc.includes('no-store') && !cc.includes('private')) {
                cache.put(request, response.clone()).catch(() => {});
              }
            }
            return response;
          })
          .catch(() => null);
        if (cached) {
          void networkPromise;
          return cached;
        }
        const fresh = await networkPromise;
        return fresh || new Response('Offline', { status: 503 });
      }),
    );
    return;
  }

  if (isShellNavigation(request, url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response && response.ok && response.type === 'basic') {
            const cc = response.headers.get('cache-control') || '';
            if (!cc.includes('no-store')) {
              const shellCache = await caches.open(SHELL_CACHE);
              shellCache.put('/__offline_shell__', response.clone()).catch(() => {});
            }
          }
          return response;
        } catch {
          const shellCache = await caches.open(SHELL_CACHE);
          const cachedShell = await shellCache.match(request) || await shellCache.match('/__offline_shell__');
          if (cachedShell) return cachedShell;
          return new Response(OFFLINE_SHELL_HTML, {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
          });
        }
      })(),
    );
  }
});
