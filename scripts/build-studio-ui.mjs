import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { Scanner } from '@tailwindcss/oxide';
import postcss from 'postcss';
import { mkdirSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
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
  { id: 'react', output: join(output, 'areas/react.css') },
  { id: 'notesreact', source: 'notes-react', output: join(output, 'areas/notes-react.css') },
  { id: 'studytools', source: 'study-tools', output: join(output, 'areas/study-tools.css') },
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

const candidates_by_sheet = new Map(sheets.map(sheet => [sheet.id, new Set()]));
for (const file of source_files) {
  const text = await readFile(file, 'utf8');
  for (const candidate of scan_marked_candidates(text)) {
    const match = candidate.match(/#tw-sheet-([a-z]+)/);
    if (match && candidates_by_sheet.has(match[1])) candidates_by_sheet.get(match[1]).add(candidate);
  }
}

const compile_sheet = async (id, source_id = id) => {
  const compiler = await compile(await tailwind_input(source_id), { loadStylesheet });
  return compiler.build([...candidates_by_sheet.get(id)]);
};

const compile_composer = async () => {
  const composer_dir = resolve('src/app/(workspace)/workspace/chat');
  const paths = source_files.filter(path => path.startsWith(join(composer_dir, '_beui') + sep) || path === join(composer_dir, 'Composer.tsx'));
  const scanner = new Scanner({ sources: [] });
  const candidates = scanner.scanFiles(await Promise.all(paths.map(async path => ({
    content: await readFile(path, 'utf8'),
    extension: path.split('.').at(-1)
  }))));
  const composer = await readFile(join(source, 'motion', 'composer.css'), 'utf8');
  const compiler = await compile([
    '@import "tailwindcss/theme.css" layer(theme);',
    '@import "tailwindcss/utilities.css";',
    composer
  ].join('\n'), { loadStylesheet });
  const sheet = postcss.parse(compiler.build(candidates));
  sheet.walkRules(rule => {
    for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
      if (parent.type === 'rule' || /keyframes$/.test(parent.name ?? '')) return;
    }
    if (rule.selector.includes('.pagelm-beui') || rule.selector.includes('.react-composer')) return;
    rule.selectors = rule.selectors.map(selector =>
      selector === ':root' || selector === ':host' ? '.pagelm-beui' : `:where(.pagelm-beui) ${selector}`
    );
  });
  return sheet.toString();
};

const compile_ui_kit = async () => {
  const kit_dir = resolve('src/app/(workspace)/_components');
  const shell_files = ['Navigation.tsx', 'WorkspaceOverlays.tsx', 'SetupPage.tsx', 'BackgroundSettings.tsx'].map(name => join(kit_dir, name));
  const paths = source_files.filter(path => path.startsWith(join(kit_dir, 'ui-kit') + sep) || shell_files.includes(path));
  const scanner = new Scanner({ sources: [] });
  const candidates = scanner.scanFiles(await Promise.all(paths.map(async path => ({
    content: await readFile(path, 'utf8'),
    extension: path.split('.').at(-1)
  }))));
  const kit = await readFile(join(source, 'motion', 'ui-kit.css'), 'utf8');
  const compiler = await compile([
    '@import "tailwindcss/theme.css" layer(theme);',
    '@import "tailwindcss/utilities.css";',
    kit
  ].join('\n'), { loadStylesheet });
  const sheet = postcss.parse(compiler.build(candidates));
  sheet.walkRules(rule => {
    for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
      if (parent.type === 'rule' || /keyframes$/.test(parent.name ?? '')) return;
    }
    if (rule.selector.includes('.pagelm-ui')) return;
    const shell = /\.(app|main-shell|workspace-bar|library-rail|island-|study-dock|mobile-nav|sidebar-scrim|setup-(page|header|layout|aside|kicker|lede|section|panel))/.test(rule.selector);
    if (shell && !rule.selector.includes('.pagelm-ui')) return;
    rule.selectors = rule.selectors.map(selector =>
      selector === ':root' || selector === ':host' ? '.pagelm-ui' : `:where(.pagelm-ui) ${selector}`
    );
  });
  return sheet.toString();
};

const compile_shadcn = async () => {
  const ui_dir = resolve('src/app/(workspace)/workspace/_studio/shadcn/ui') + sep;
  const screens = new Set([
    resolve('src/app/(workspace)/_design/Composer.tsx'),
    resolve('src/app/(workspace)/_design/Home.tsx'),
    resolve('src/app/(workspace)/_design/Shell.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/motion/button/base.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/motion/drawer.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/motion/dock.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/orbui/status-pill.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/orbui/text-shimmer.tsx'),
    resolve('src/app/(workspace)/_components/ui-kit/components/wensity/animated-hamburger-menu.tsx'),
  ]);
  const paths = source_files.filter(path => path.startsWith(ui_dir) || screens.has(path));
  const scanner = new Scanner({ sources: [] });
  const candidates = scanner.scanFiles(await Promise.all(paths.map(async path => ({
    content: await readFile(path, 'utf8'),
    extension: path.split('.').at(-1),
  }))));
  const shadcn_theme = await readFile(join(source, 'shadcn.css'), 'utf8');
  const compiler = await compile(shadcn_theme, { loadStylesheet });
  return compiler.build(candidates);
};

const widget_css = await compile_sheet('widget');
const ui_kit_css = await compile_ui_kit();
const shadcn_css = await compile_shadcn();

await mkdir(output, { recursive: true });
await mkdir(join(output, 'areas'), { recursive: true });
await mkdir(lesson_output, { recursive: true });

await Promise.all([
  rm(join(output, 'vendor/studio-ui.js'), { force: true }),
  rm('src/app/(workspace)/_runtime/runtime.generated.js', { force: true }),
  (async () => {
    // fonts.css is only @font-face declarations; keep the Tailwind banner and raw descriptors.
    const compiled = await compile(`${theme}\n${fonts}`, { loadStylesheet });
    await writeFile(join(output, 'fonts.css'), compiled.build([]));
  })(),
  ...sheets.map(async sheet => {
    const css = sheet.bundle_only ? widget_css : await compile_sheet(sheet.id, sheet.source);
    if (!sheet.bundle_only) {
      await mkdir(dirname(sheet.output), { recursive: true });
      await writeFile(sheet.output, sheet.id === 'react' ? `${css}\n${await compile_composer()}` : sheet.id === 'amoled' ? `${css}\n${ui_kit_css}` : css);
      if (sheet.id === 'style') {
        // The Lantern surfaces (Home, Sessions, Studio, Notebooks, Sources) skip the
        // legacy sheets, so their compiled arbitrary utilities ship separately.
        const utilities = postcss.root();
        const layer = postcss.atRule({ name: 'layer', params: 'utilities' });
        utilities.append(layer);
        postcss.parse(css).walkRules(rule => {
          const parent = rule.parent;
          if (!parent || parent.type !== 'atrule' || parent.name !== 'layer' || parent.params !== 'utilities') return;
          if (!rule.selector.includes('tw-sheet-style')) return;
          layer.append(rule.clone());
        });
        await writeFile(join(output, 'utilities.css'), utilities.toString());
      }
    }
  }),
  writeFile(join(output, 'areas/shadcn.css'), shadcn_css),
  build({
    stdin: {
      contents: [
        '@import "fullcalendar/skeleton.css";',
        '@import "fullcalendar/themes/classic/palette.css";',
        '@import "fullcalendar/themes/classic/theme.css";',
        '@import "reveal.js/reveal.css";',
        '@import "./scripts/studio-ui/style.css";',
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'css',
    },
    outfile: `${output}/vendor/studio-ui.css`,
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


// Public workspace styles are not fingerprinted by Next.
// A deterministic build revision prevents stale CSS from mixing with new markup.
await mkdir(join(output, 'vendor'), { recursive: true });
await copyFile(resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(output, 'vendor/pdf.worker.min.mjs'));

const assets = [join(output,'fonts.css'), join(output, 'utilities.css'), join(output, 'areas/shadcn.css'), ...sheets.filter(sheet=>sheet.output.startsWith(output+'/')).map(sheet=>sheet.output)].sort();
const revision = createHash('sha256');
for (const entry of assets) revision.update(entry).update(await readFile(entry));
const generatedAssetsPath = 'src/app/(workspace)/_runtime/assets.generated.ts';
mkdirSync(dirname(generatedAssetsPath), { recursive: true });
await writeFile(generatedAssetsPath,
  'export const workspace_asset_version = ' + JSON.stringify(revision.digest('hex').slice(0,16)) + ';\n');
