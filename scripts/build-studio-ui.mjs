import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const source = resolve('styles/workspace');
const output = 'public/workspace-preview';
const theme = await readFile(join(source, 'theme.css'), 'utf8');
const workspace_css = async path => {
  const css = await readFile(path, 'utf8');
  return (await compile(`${theme}\n${css}`)).build([]);
};

const entries = (await readdir(source, { recursive: true })).filter(path =>
  path.endsWith('.css') && path !== 'theme.css');
const widget_styles = resolve('scripts/studio-ui/style.css');
const widgets = await workspace_css(widget_styles);

await Promise.all([
  ...entries.map(async entry => {
    const path = join(output, entry);
    const css = await workspace_css(join(source, entry));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, css);
  }),
  build({
    entryPoints: ['scripts/studio-ui/index.ts'],
    outfile: `${output}/vendor/studio-ui.js`,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    legalComments: 'none',
    logLevel: 'info',
    plugins: [{
      name: 'tailwind-workspace-widgets',
      setup(context) {
        context.onLoad({ filter: /[\\/]studio-ui[\\/]style\.css$/ }, ({ path }) => path === widget_styles ? ({
          contents: widgets,
          loader: 'css',
          resolveDir: dirname(path)
        }) : null);
      }
    }]
  })
]);
