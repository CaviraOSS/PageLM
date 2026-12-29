import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/app/(workspace)/_components/WorkspaceShell.tsx');

test('first-party workspace and embedded styles are built by Tailwind without Preflight', () => {
  const entries = [...app.matchAll(/href=\{asset_url\("\/assets\/workspace\/([\w/-]+\.css)"\)\}/g)]
    .map(([, path]) => path)
    .filter(path => path !== 'fonts.css' && !path.startsWith('vendor/'));
  const ids = { 'style.css': 'style', 'amoled.css': 'amoled', 'refine.css': 'refine', 'areas/studio.css': 'studio', 'areas/notes-planner.css': 'notesplanner', 'areas/smartnotes.css': 'smartnotes', 'areas/practice.css': 'practice', 'areas/podcast.css': 'podcast' };
  for (const path of entries) {
    const output = read(`public/assets/workspace/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    assert.match(output, /@layer utilities\s*\{/, path);
    assert.ok(output.includes(`#tw-sheet-${ids[path]}`), path);
  }
  for (const [path, id] of [['lesson-kit.css', 'lessonkit'], ['lesson-frame.css', 'lessonframe']]) {
    const output = read(`public/assets/lessons/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    assert.match(output, /@layer utilities\s*\{/, path);
    assert.ok(output.includes(`#tw-sheet-${id}`), path);
  }
  // Handwritten selector stylesheets are gone: the CSS sources only carry the Tailwind theme,
  // fonts and the keyframes that utilities reference.
  const sources = readdirSync(new URL('../styles/workspace', import.meta.url), { recursive: true }).filter(path => path.endsWith('.css'));
  for (const path of sources) {
    const source = read(`styles/workspace/${path}`);
    if (path === 'theme.css') assert.match(source, /@theme/);
    else if (path === 'fonts.css') assert.match(source, /@font-face/);
    else if (path.startsWith('motion/')) assert.doesNotMatch(source, /(^|\n)\s*[.#[]/);
    else assert.fail(`unexpected handwritten stylesheet: ${path}`);
  }
  assert.doesNotMatch(read('scripts/studio-ui/style.css'), /@apply\s/);
  assert.match(read('scripts/studio-ui/style.css'), /@import "tailwindcss\/utilities\.css" layer\(utilities\);/);
  assert.match(read('public/assets/workspace/vendor/studio-ui.css'), /\.studio-tablist/);
});

test('Sessions and Sources use a scoped black palette while Studio keeps its own palette', () => {
  const css = read('public/assets/workspace/amoled.css');
  const root = read('src/app/(workspace)/_components/tailwind-root.ts');
  assert.match(root, /_#main_\.page-scroll:has\(\.session-stack,_\.sources-shell\)\]:\[--workspace-surface:#000\]/);
  assert.match(root, /_#main_\.page-scroll:has\(\.session-stack,_\.sources-shell\)\]:\[--workspace-control:#000\]/);
  assert.doesNotMatch(css, /:has\(\.sources-shell, \.studio-toolbar\)/);
  assert.match(root, /_#main_\.page-scroll:has\(\.studio-toolbar\)\]:\[--workspace-surface:#060606\]/);
});

test('no standalone HTML templates remain in the public workspace', () => {
  assert.equal(existsSync(new URL('../public/workspace-preview', import.meta.url)), false);
  const files = readdirSync(new URL('../public', import.meta.url), { recursive: true });
  assert.deepEqual(files.filter(path => path.endsWith('.html')), []);
  assert.doesNotMatch(app, /workspace-preview/);
  const runtime = read('src/app/(workspace)/_runtime/live.js');
  assert.doesNotMatch(runtime, /workspace-preview/);
  assert.match(runtime, /\/assets\/lessons\//);
  assert.match(runtime, /\/assets\/notes\/style-previews\//);
});

test('session chat suppresses only the material while Studio has color-coded shortcut icons', () => {
  const css = read('public/assets/workspace/amoled.css');
  const app = read('src/app/(workspace)/_runtime/app.js'), live = read('src/app/(workspace)/_runtime/live.js');
  const root = read('src/app/(workspace)/_components/tailwind-root.ts');
  assert.match(root, /html:where\(&:where\(\*,#tw-sheet-amoled\)\)\.session-chat_#atmosphere\]:\[visibility:hidden\]/);
  assert.match(root, /_#main_\.page-scroll\]:\[background-color:transparent\]/);
  assert.match(css, /visibility:\s*hidden/);
  assert.match(app, /classList\.toggle\('session-chat',state\.route==='learn'/);
  assert.match(live, /data-route-color="\$\{route\}"/);
  assert.match(live, /data-chat-studio-route/);
  assert.match(live, /podcast_topic=topic;podcast_create_request\+\+/);
  assert.match(live, /function unified_provider_grid\(/);
  assert.match(live, /model_picker_list_markup\(\)\s*\{\s*const providers = models_providers\(\)\.filter/);
});


test('settings provider picker has one entry per provider and opens capability-specific configuration', () => {
  const live = read('src/app/(workspace)/_runtime/live.js');
  const code = live.slice(live.indexOf('function settings_provider_entries()'), live.indexOf('function settings_providers_markup()'));
  const ctx = vm.createContext({
    setup_providers_list: [{id:'openai',label:'OpenAI',configured:true},{id:'ollama',label:'Ollama'}],
    tts_data: {providers:[{id:'openai',label:'OpenAI',configured:true},{id:'gradium',label:'Gradium'},{id:'eleven',label:'ElevenLabs'}]},
    setup_provider_id: 'openai', settings_audio_selected:'', setup_provider_filter:'', tts_error:'',
    esc:String, setup_provider_mark:()=>'', icon:()=>''
  });
  vm.runInContext(code, ctx);
  assert.equal(vm.runInContext('settings_provider_entries().length',ctx),4);
  const markup=vm.runInContext('unified_provider_grid()',ctx);
  assert.match(markup,/id="settingsProviderCatalog" class="settings-provider-catalog[^"]*">/);
  assert.equal((markup.match(/data-setup-provider="openai"/g)||[]).length,1);
  assert.doesNotMatch(markup,/data-tts-provider="openai"/);
  assert.match(markup,/class="[^"]*\bsetup-provider-filter\b[^"]*"/);
  assert.match(vm.runInContext('settings_provider_modes_markup()',ctx),/data-tts-provider="openai"/);
  vm.runInContext("settings_audio_selected='eleven';setup_provider_filter='elevenlabs'",ctx);
  const audioMarkup=vm.runInContext('unified_provider_grid()',ctx);
  assert.match(audioMarkup,/id="settingsProviderCatalog" class="settings-provider-catalog[^"]*">/);
  assert.match(audioMarkup,/aria-checked="true"[^>]+data-tts-provider="eleven"/);
  assert.match(audioMarkup,/data-total="4">1\/4/);
  assert.match(live, /setup-provider-grid\]:\[max-height:310px\]/);
  assert.match(live, /setup-provider-grid\]:\[overflow-y:auto\]/);
  assert.match(live, /setup-provider-filter\]:\[width:100%\]/);
});


test('workspace CSS links are versioned with the generated build digest', () => {
  assert.match(read('src/app/(workspace)/_runtime/assets.generated.ts'), /workspace_asset_version = "[a-f0-9]{16}"/);
  assert.match(app,/path \+ '\?v=' \+ workspace_asset_version/);
  assert.equal([...app.matchAll(/href=\{asset_url\("\/assets\/workspace\//g)].length,10);
});
