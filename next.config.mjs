/** @type {import('next').NextConfig} */
const config = { typescript: { tsconfigPath: 'tsconfig.next.json' }, serverExternalPackages: ['longmemory', 'better-sqlite3'] };
export default config;
