import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';

const outdir = 'public/workspace-preview/vendor';
mkdirSync(outdir, { recursive: true });

await build({
  entryPoints: ['scripts/studio-ui/index.ts'],
  outfile: `${outdir}/studio-ui.js`,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'none',
  logLevel: 'info'
});
