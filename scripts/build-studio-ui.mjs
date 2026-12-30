import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const source = resolve('styles/workspace');
const output = 'public/assets/workspace';
const lesson_output = 'public/assets/lessons';
const theme = await readFile(join(source, 'theme.css'), 'utf8');
const fonts = await readFile(join(source, 'fonts.css'), 'utf8');
const widget_style = resolve('scripts/studio-ui/style.css');

const tailwind_input = async id => {
  const motion = await readFile(join(source, 'motion', `${id}.css`), 'utf8');
  return [
    '@layer vendor, theme, utilities;',
    '@import "tailwindcss/theme.css" layer(theme);',
    '@import "tailwindcss/utilities.css" layer(utilities);',
    theme,
    motion
  ].join('\n');
};

const loadStylesheet = async id => {
  const path = join('node_modules', id);
  return { path, base: process.cwd(), content: await readFile(path, 'utf8') };
};

const sheets = [
  { id: 'style', output: join(output, 'style.css') },
  { id: 'amoled', output: join(output, 'amoled.css') },
  { id: 'refine', output: join(output, 'refine.css') },
  { id: 'studio', output: join(output, 'areas/studio.css') },
  { id: 'notesplanner', output: join(output, 'areas/notes-planner.css') },
  { id: 'smartnotes', output: join(output, 'areas/smartnotes.css') },
  { id: 'practice', output: join(output, 'areas/practice.css') },
  { id: 'podcast', output: join(output, 'areas/podcast.css') },
  { id: 'widget', output: join(output, 'vendor/studio-ui.css'), bundle_only: true },
  { id: 'lessonkit', output: join(lesson_output, 'lesson-kit.css') },
  { id: 'lessonframe', output: join(lesson_output, 'lesson-frame.css') }
];

// Style markers start with [, contain the sheet marker and never contain spaces;
// walking bracket pairs avoids tripping over quotes in CSS values.
const scan_marked_candidates = text => {
  const found = new Set();
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '[') continue;
    let j = i;
    let token = '';
    while (j < text.length && text[j] === '[') {
      let depth = 0;
      let k = j;
      for (; k < text.length; k++) {
        if (text[k] === '[') depth++;
        else if (text[k] === ']') {
          depth--;
          if (depth === 0) { k++; break; }
        }
      }
      if (depth !== 0) break;
      token += text.slice(j, k);
      j = k;
      if (text[j] === '!') { token += '!'; j++; }
      if (text[j] === ':' && text[j + 1] === '[') { token += ':'; j++; continue; }
      break;
    }
    if (token.includes('#tw-sheet-')) {
      found.add(token.replaceAll("\\'", "'"));
      i = j - 1;
    }
  }
  return found;
};

const source_files = [];
const collect_files = async dir => {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await collect_files(path);
    else if (/\.(tsx?|jsx?|mjs)$/.test(entry.name) && !entry.name.endsWith('runtime.generated.js')) source_files.push(path);
  }
};
await collect_files(resolve('src/app'));
source_files.push(resolve('scripts/studio-ui/index.ts'));

const candidates_by_sheet = new Map(sheets.map(sheet => [sheet.id, new Set()]));
for (const file of source_files) {
  const text = await readFile(file, 'utf8');
  for (const candidate of scan_marked_candidates(text)) {
    const match = candidate.match(/#tw-sheet-([a-z]+)/);
    if (match && candidates_by_sheet.has(match[1])) candidates_by_sheet.get(match[1]).add(candidate);
  }
}

const compile_sheet = async id => {
  const compiler = await compile(await tailwind_input(id), { loadStylesheet });
  return compiler.build([...candidates_by_sheet.get(id)]);
};

const widget_css = await compile_sheet('widget');

await mkdir(output, { recursive: true });
await mkdir(lesson_output, { recursive: true });

await Promise.all([
  // Keep the remaining compatibility code in module scope. It must not
  // publish classic-script globals (notably the old history() view).
  (async () => {
    const runtime = 'src/app/(workspace)/_runtime';
    const parts = await Promise.all(['app.js', 'live.js', 'amoled.js'].map(entry => readFile(join(runtime, entry), 'utf8')));
    await writeFile(join(runtime, 'runtime.generated.js'), 'export function initializeWorkspace() {\n' + parts.join('\n;\n') + '\n}\n');
  })(),
  (async () => {
    // fonts.css is only @font-face declarations; keep the Tailwind banner and raw descriptors.
    const compiled = await compile(`${theme}\n${fonts}`, { loadStylesheet });
    await writeFile(join(output, 'fonts.css'), compiled.build([]));
  })(),
  ...sheets.map(async sheet => {
    const css = sheet.bundle_only ? widget_css : await compile_sheet(sheet.id);
    if (!sheet.bundle_only) {
      await mkdir(dirname(sheet.output), { recursive: true });
      await writeFile(sheet.output, css);
    }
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
        context.onLoad({ filter: /[\\/]node_modules[\\/].*\.css$/ }, async ({ path }) => {
          const raw = (await readFile(path, 'utf8')).replace(/^\s*@charset\s+[^;]+;/i, '');
          return { contents: '@layer vendor {\n' + raw + '\n}\n', loader: 'css', resolveDir: dirname(path) };
        });
        context.onLoad({ filter: /[\\/]studio-ui[\\/]style\.css$/ }, ({ path }) => path === widget_style ? ({ contents: widget_css, loader: 'css', resolveDir: dirname(path) }) : null);
      }
    }]
  })
]);


// Public workspace styles and the widget script are not fingerprinted by Next.
// A deterministic build revision prevents stale CSS from mixing with new markup.
const assets = [join(output,'fonts.css'), ...sheets.filter(sheet=>sheet.output.startsWith(output+'/')).map(sheet=>sheet.output), join(output,'vendor/studio-ui.js')].sort();
const revision = createHash('sha256');
for (const entry of assets) revision.update(entry).update(await readFile(entry));
await writeFile('src/app/(workspace)/_runtime/assets.generated.ts',
  'export const workspace_asset_version = ' + JSON.stringify(revision.digest('hex').slice(0,16)) + ';\n');
