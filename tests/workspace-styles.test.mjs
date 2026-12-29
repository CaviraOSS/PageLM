import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/app/(workspace)/_components/WorkspaceShell.tsx');

test('first-party workspace and embedded styles are built by Tailwind without Preflight', () => {
  const entries = [...app.matchAll(/href="\/assets\/workspace\/([\w/-]+\.css)"/g)]
    .map(([, path]) => path)
    .filter(path => !path.startsWith('vendor/'))
    .concat('lesson-kit.css', 'lesson-frame.css');
  for (const path of entries) {
    const folder = path.startsWith('lesson-') ? 'lessons' : 'workspace';
    const output = read(`public/assets/${folder}/${path}`);
    assert.match(output, /^\/\*! tailwindcss v4/, path);
    assert.doesNotMatch(output, /@apply\s|@theme\s|box-sizing:\s*border-box;\s*border:\s*0 solid;/, path);
    const source = read(`styles/workspace/${path}`);
    assert.match(source, path === 'fonts.css' ? /@font-face/ : /@apply\s/, path);
  }
  assert.match(read('scripts/studio-ui/style.css'), /@apply\s/);
  assert.match(read('public/assets/workspace/vendor/studio-ui.css'), /\.studio-tablist/);
});

test('Sessions and Sources use a scoped black palette while Studio keeps its own palette', () => {
  const css = read('public/assets/workspace/amoled.css');
  const scope = css.match(/#main \.page-scroll:has\(\.session-stack, \.sources-shell\)\s*\{([^}]+)\}/)?.[1];
  assert.ok(scope, 'Sessions and Sources need a shared route-local palette');
  assert.match(scope, /--workspace-surface:\s*#000\b/);
  assert.match(scope, /--workspace-control:\s*#000\b/);
  assert.doesNotMatch(css, /:has\(\.sources-shell, \.studio-toolbar\)/);
  assert.match(css, /:has\(\.studio-toolbar\)\s*\{\s*--workspace-surface:\s*#060606\b/);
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
  const css = read('styles/workspace/amoled.css'), studio = read('styles/workspace/areas/studio.css');
  const app = read('src/app/(workspace)/_runtime/app.js'), live = read('src/app/(workspace)/_runtime/live.js');
  assert.match(css, /html\.session-chat #atmosphere\s*\{\s*@apply invisible/);
  assert.match(app, /classList\.toggle\('session-chat',state\.route==='learn'/);
  assert.match(css, /#main \.page-scroll\s*\{\s*@apply bg-\[transparent\]/);
  assert.match(studio, /data-route-color="podcast"/);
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
    setup_provider_id: 'openai', settings_audio_selected:'', settings_provider_picker_open:false, setup_provider_filter:'', tts_error:'',
    esc:String, setup_provider_mark:()=>'', icon:()=>''
  });
  vm.runInContext(code, ctx);
  assert.equal(vm.runInContext('settings_provider_entries().length',ctx),4);
  const markup=vm.runInContext('unified_provider_grid()',ctx);
  assert.match(markup,/aria-expanded="false"/);
  assert.equal((markup.match(/data-setup-provider="openai"/g)||[]).length,1);
  assert.doesNotMatch(markup,/data-tts-provider="openai"/);
  assert.match(markup,/class="setup-provider-filter"/);
  assert.match(vm.runInContext('settings_provider_modes_markup()',ctx),/data-tts-provider="openai"/);
  vm.runInContext("settings_audio_selected='eleven';settings_provider_picker_open=true;setup_provider_filter='elevenlabs'",ctx);
  const audioMarkup=vm.runInContext('unified_provider_grid()',ctx);
  assert.match(audioMarkup,/aria-expanded="true"/);
  assert.match(audioMarkup,/aria-checked="true"[^>]+data-tts-provider="eleven"/);
  assert.match(audioMarkup,/data-total="4">1\/4/);
  const css=read('styles/workspace/amoled.css');
  assert.match(css,/\.settings-provider-catalog \.setup-provider-grid \{[^}]*@apply max-h-none; @apply overflow-visible/);
  assert.match(css,/\.settings-provider-catalog \.setup-provider-filter \{[^}]*@apply w-full/);
});
