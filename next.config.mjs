const dev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');
const dev_only_extensions = dev ? ['dev.tsx'] : [];

/** @type {import('next').NextConfig} */
const config = {
  distDir: dev ? '.next-dev' : '.next',
  typescript: { tsconfigPath: 'tsconfig.next.json' },
  serverExternalPackages: ['longmemory', 'better-sqlite3'],
  // Keep hydration independent of the HMR socket in proxied development previews.
  ...(dev ? { experimental: { reactDebugChannel: false } } : {}),
  // The dev server is opened at http://127.0.0.1:<port>; allow that host for
  // the HMR websocket so dev pages hydrate (Next otherwise blocks the host).
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // Route files ending in `.dev.tsx` (the component playground) exist on the
  // development server only; production builds never see them as routes and
  // never bundle their graph.
  pageExtensions: ['tsx', 'ts', 'jsx', 'js', ...dev_only_extensions],
};
export default config;
