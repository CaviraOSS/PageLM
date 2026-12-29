import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { readFile, writeFile } from 'node:fs/promises';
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

const smartnotes = await compile(await readFile('scripts/studio-ui/smartnotes.css', 'utf8'));
await writeFile('public/workspace-preview/areas/smartnotes.css', smartnotes.build([]));
