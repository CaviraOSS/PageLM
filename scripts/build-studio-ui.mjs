import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const source = resolve('styles/workspace');
const output = 'public/assets/workspace';
const lesson_output = 'public/assets/lessons';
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
  // Keep the remaining compatibility code in module scope. It must not
  // publish classic-script globals (notably the old history() view).
  (async () => {
    const runtime = 'src/app/(workspace)/_runtime';
    const parts = await Promise.all(['app.js', 'live.js', 'amoled.js'].map(entry => readFile(join(runtime, entry), 'utf8')));
    await writeFile(join(runtime, 'runtime.generated.js'), 'export function initializeWorkspace() {\n' + parts.join('\n;\n') + '\n}\n');
  })(),
  ...entries.map(async entry => {
    const target = ['lesson-kit.css', 'lesson-frame.css'].includes(entry) ? lesson_output : output;
    const path = join(target, entry);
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
