import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const work = mkdtempSync(join(tmpdir(), 'pagelm-setup-'));
let setup, generate, server, port;

before(async () => {
  setup = await import('../dist/modules/llm/setup.js');
  ({ generate } = await import('../dist/modules/llm/index.js'));
  server = createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'gpt-setup-live' }, { id: 'gpt-setup-other' }] }));
      return;
    }
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'setup ok' } }] }));
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
after(() => {
  server?.closeAllConnections?.();
  server?.close();
  process.chdir(root);
  rmSync(work, { recursive: true, force: true });
});

const scratch = () => {
  const dir = mkdtempSync(join(work, 'case-'));
  return dir;
};

test('detects when first-run setup is required', () => {
  const dir = scratch();
  assert.equal(setup.setup_required({}, dir), true);
  assert.equal(setup.setup_required({ LLM_PROVIDER: 'ollama' }, dir), false);
  assert.equal(setup.setup_required({ OPENAI_API_KEY: 'key' }, dir), false);
  assert.equal(setup.setup_required({ GROQ_API_KEY: 'key' }, dir), false);
  mkdirSync(join(dir, 'storage'), { recursive: true });
  writeFileSync(join(dir, 'storage', 'model-settings.json'), JSON.stringify({ provider: 'openai', model: 'saved-model' }));
  assert.equal(setup.setup_required({}, dir), false);
});

test('updates .env in place preserving comments, unrelated lines, quoting and permissions', () => {
  const dir = scratch();
  const env_path = join(dir, '.env');
  writeFileSync(env_path, '# keep this comment\nAPP_PORT=2001\nCUSTOM="a # b"\nOPENAI_API_KEY=old\n');
  setup.update_env_file(dir, {
    OPENAI_API_KEY: 'sk-new # value with "quotes"',
    OPENAI_MODEL: 'gpt-new',
    OLLAMA_MODEL: 'llama4'
  });
  const content = readFileSync(env_path, 'utf8');
  assert.match(content, /^# keep this comment$/m);
  assert.match(content, /^APP_PORT=2001$/m);
  assert.match(content, /^CUSTOM="a # b"$/m);
  assert.equal((content.match(/^OPENAI_API_KEY=/gm) || []).length, 1);
  assert.match(content, /^OPENAI_API_KEY="sk-new # value with \\"quotes\\""$/m);
  assert.match(content, /^OPENAI_MODEL=gpt-new$/m);
  assert.match(content, /^OLLAMA_MODEL=llama4$/m);
  assert.equal(statSync(env_path).mode & 0o777, 0o600);
  assert.throws(() => setup.update_env_file(dir, { OPENAI_API_KEY: 'bad\nline' }), /invalid/i);
  assert.throws(() => setup.update_env_file(dir, { OPENAI_API_KEY: 'bad\u0000' }), /invalid/i);
  assert.throws(() => setup.update_env_file(dir, { 'bad-key': 'value' }), /invalid/i);
  // Deleting an existing key removes its line.
  setup.update_env_file(dir, { OPENAI_MODEL: null });
  assert.doesNotMatch(readFileSync(env_path, 'utf8'), /^OPENAI_MODEL=/m);
  assert.match(readFileSync(env_path, 'utf8'), /^OPENAI_API_KEY=/m);
});

test('validates and saves setup to .env, process env and model state', async () => {
  const dir = scratch();
  const previous_cwd = process.cwd();
  const saved = {};
  const names = ['LLM_PROVIDER', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL'];
  for (const name of names) saved[name] = process.env[name];
  process.chdir(dir);
  try {
    const input = {
      provider: 'openai',
      apiKey: 'sk-setup-key',
      baseUrl: `http://127.0.0.1:${port}/v1`,
      model: 'gpt-setup-live'
    };
    assert.throws(() => setup.save_setup({ ...input, provider: 'missing-provider' }), err => err.status === 400 && /unsupported/i.test(err.message));
    assert.throws(() => setup.save_setup({ ...input, model: '' }), err => err.status === 400);
    assert.throws(() => setup.save_setup({ ...input, apiKey: '' }), /credentials/i);
    assert.throws(() => setup.save_setup({ ...input, apiKey: 'k', baseUrl: 'http://example.com/v1' }), /invalid model url/i);
    assert.equal(existsSync(join(dir, '.env')), false, 'failed validation must not touch .env');

    const result = setup.save_setup(input);
    assert.deepEqual(result, { provider: 'openai', model: 'gpt-setup-live', setupRequired: false });
    const env_text = readFileSync(join(dir, '.env'), 'utf8');
    assert.match(env_text, /^LLM_PROVIDER=openai$/m);
    assert.match(env_text, /^OPENAI_API_KEY=sk-setup-key$/m);
    assert.match(env_text, /^OPENAI_BASE_URL=http:\/\/127\.0\.0\.1:\d+\/v1$/m);
    assert.match(env_text, /^OPENAI_MODEL=gpt-setup-live$/m);
    assert.equal(statSync(join(dir, '.env')).mode & 0o777, 0o600);
    assert.equal(process.env.LLM_PROVIDER, 'openai');
    assert.equal(process.env.OPENAI_API_KEY, 'sk-setup-key');
    assert.equal(process.env.OPENAI_MODEL, 'gpt-setup-live');
    assert.equal(JSON.parse(readFileSync(join(dir, 'storage', 'model-settings.json'), 'utf8')).model, 'gpt-setup-live');
    assert.equal(setup.setup_required(process.env), false);
    assert.equal(await generate('prompt', 'topic'), 'setup ok');

    // Blank base URL falls back to the provider default and is not written.
    const ollama = setup.save_setup({ provider: 'ollama', model: 'llama4', baseUrl: '' }, process.env);
    assert.equal(ollama.provider, 'ollama');
    assert.doesNotMatch(readFileSync(join(dir, '.env'), 'utf8'), /^OLLAMA_BASE_URL=/m);
    assert.equal(process.env.LLM_PROVIDER, 'ollama');
    // Blank API key keeps an existing saved key for connection updates.
    process.env.OPENAI_API_KEY = 'existing-key';
    setup.save_setup({ provider: 'openai', apiKey: '', baseUrl: '', model: 'gpt-other' }, process.env);
    const updated = readFileSync(join(dir, '.env'), 'utf8');
    assert.match(updated, /^OPENAI_API_KEY=existing-key$/m);
    assert.doesNotMatch(updated, /^OPENAI_BASE_URL=/m);
  } finally {
    process.chdir(previous_cwd);
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
    }
  }
});

test('discovers models with candidate credentials without saving them', async () => {
  const dir = scratch();
  const previous_cwd = process.cwd();
  process.chdir(dir);
  try {
    const result = await setup.discover_setup_models({
      provider: 'openai', apiKey: 'candidate-key', baseUrl: `http://127.0.0.1:${port}/v1`
    }, {});
    assert.equal(result.provider, 'openai');
    assert.equal(result.remoteError, null);
    assert.ok(result.models.some(model => model.id === 'gpt-setup-live' && model.source === 'provider'));
    assert.equal(existsSync(join(dir, '.env')), false);
    assert.equal(existsSync(join(dir, 'storage', 'model-settings.json')), false);
    assert.equal(process.env.OPENAI_API_KEY, undefined);
    await assert.rejects(setup.discover_setup_models({ provider: 'openai', apiKey: '', baseUrl: '' }, {}), /credentials/i);
    await assert.rejects(setup.discover_setup_models({ provider: 'nope' }, {}), err => err.status === 400);
  } finally {
    process.chdir(previous_cwd);
  }
});

test('provider metadata is secret-free and reports configuration', () => {
  const providers = setup.setup_providers({ OPENAI_API_KEY: 'super-secret-value' });
  const serialized = JSON.stringify(providers);
  assert.equal(serialized.includes('super-secret-value'), false);
  const openai = providers.find(provider => provider.id === 'openai');
  assert.equal(openai.label, 'OpenAI');
  assert.equal(openai.apiKeyEnv, 'OPENAI_API_KEY');
  assert.equal(openai.baseUrlEnv, 'OPENAI_BASE_URL');
  assert.equal(openai.modelEnv, 'OPENAI_MODEL');
  assert.equal(openai.baseUrl, 'https://api.openai.com/v1');
  assert.equal(openai.modelDefault, 'gpt-4o-mini');
  assert.equal(openai.keyRequired, true);
  assert.equal(openai.configured, true);
  assert.equal(openai.logo, '/provider-logos/openai.svg');
  assert.match(openai.accent, /^#[0-9a-f]{6}$/i);
  for (const provider of providers) {
    assert.match(provider.logo, /^\/provider-logos\/[a-z0-9.-]+$/);
    assert.ok(existsSync(join(root, 'public', provider.logo.slice(1))), `missing logo for ${provider.id}`);
    assert.match(provider.accent, /^#[0-9a-f]{6}$/i);
  }
  const claude = providers.find(provider => provider.id === 'claude');
  assert.equal(claude.apiKeyEnv, 'ANTHROPIC_API_KEY');
  assert.equal(claude.baseUrlEnv, null);
  assert.ok(providers.some(provider => provider.id === 'leaflow'));
  const ollama = providers.find(provider => provider.id === 'ollama');
  assert.equal(ollama.keyRequired, false);
  assert.equal(ollama.configured, true);
});

test('routes, chats flag, wizard, styling and docs are wired', () => {
  const read = path => readFileSync(join(root, path), 'utf8');
  const setup_route = read('src/app/api/v1/setup/route.ts');
  const discover_route = read('src/app/api/v1/setup/discover/route.ts');
  const chats_route = read('src/app/chats/[[...id]]/route.ts');
  const wizard = read('src/app/(workspace)/_components/SetupPage.tsx');
  const intro = read('src/app/(workspace)/_components/onboarding/Opening.tsx');
  const intro_css = read('src/app/(workspace)/_components/onboarding/onboarding.css');
  const flow = read('src/app/(workspace)/_components/onboarding/OnboardingFlow.tsx');
  const connect = read('src/app/(workspace)/_components/onboarding/ConnectAI.tsx');
  const providers = read('src/app/(workspace)/_components/ProviderSettings.tsx');
  const models = read('src/app/(workspace)/workspace/models/ModelsPage.tsx');
  const css = read('public/assets/workspace/style.css');
  const env = read('.env.example');
  const readme = read('README.md');
  assert.match(setup_route, /allowed\(req\)/);
  assert.match(setup_route, /export async function GET/);
  assert.match(setup_route, /export async function POST/);
  assert.match(discover_route, /allowed\(req\)/);
  assert.match(chats_route, /setupRequired/);
  assert.match(wizard, /<ProviderSettings\b[^>]*onComplete=\{onComplete\}/);
  assert.match(models, /<ProviderSettings\b/);
  assert.match(providers, /onClick=\{onComplete\}[^>]*>Skip for now/);
  assert.match(providers, /await .*?['"]\/api\/v1\/setup['"][\s\S]*?onSaved\(/);
  for (const needle of ['/api/v1/setup', '/api/v1/setup/discover', 'setup-provider-grid', 'setup-provider-mark', 'setup-provider-check', 'setup-provider-search', 'setup-model-list', 'setup-field-grid', 'pixel-loader', 'inline-loading']) {
    assert.ok(providers.includes(needle), `ProviderSettings should include ${needle}`);
  }
  assert.doesNotMatch(providers + connect, /(?:innerHTML|localStorage|sessionStorage|indexedDB|document\.cookie)/);
  assert.match(providers, /type="password"/);
  assert.match(providers, /autoComplete="new-password"/);
  assert.match(css, /^\/\*! tailwindcss v4/);
  assert.match(css, /@layer utilities/);
  assert.ok(css.includes('#tw-sheet-style'));
  assert.match(wizard, /<SetupTitleBar\s*\/>/);
  assert.match(wizard, /ariaLabel="Decorative pen" checked=\{prefs\.showPen\}/);
  assert.match(intro, /Welcome to PageLM/);
  assert.match(intro, /Press Enter/);
  assert.match(flow, /<ConnectAI\b/);
  assert.match(flow, /label: 'Connect AI'/);
  assert.match(connect, /\/api\/v1\/setup/);
  assert.match(connect, /\/api\/v1\/setup\/discover/);
  assert.match(connect, /type=\{visible \? 'text' : 'password'\}/);
  assert.doesNotMatch(connect, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  assert.match(intro_css, /border-radius: 8px/);
  assert.doesNotMatch(intro_css, /box-shadow: 0 10px 34px/);
  for (const token of ['lm-setup-split', 'setup-panel', 'setup-provider-fallback', 'setup-section', 'setup-panel-chip']) {
    assert.ok((wizard + providers).includes(token), `setup markup should include ${token}`);
  }
  assert.doesNotMatch(css, /body\.setup-mode [^{]*display:\s*none/);
  assert.match(css, /@keyframes pixel-loader/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(providers, /provider\.logo/);
  assert.match(providers, /provider\.accent/);
  assert.match(providers, /data-brand=/);
  assert.match(providers, /<Icon name="search"/);
  assert.match(providers, /type="radio"/);
  assert.match(css, /@keyframes setup-card-in/);
  assert.match(css, /@keyframes setup-check-pop/);
  assert.match(css, /@keyframes setup-model-in/);
  assert.match(css, /--pixel-base/);
  assert.match(css, /--pixel-peak/);
  assert.match(env, /web setup|first-run|first run|\.env/i);
  assert.match(readme, /first-run|first run|setup/i);
  assert.match(readme, /\/api\/v1\/setup/);
});

test('React settings retain provider capabilities and settings API contracts', () => {
  const read = path => readFileSync(join(root, 'src/app/(workspace)/_components', path), 'utf8');
  const providers = read('ProviderSettings.tsx');
  const tools = read('SettingsTools.tsx');
  assert.match(providers, /function mergeProviders\(/);
  assert.match(providers, /item\.id === 'eleven' \? 'elevenlabs'/);
  assert.match(providers, /settingsProviderCatalog/);
  assert.match(providers, /role="group" aria-label="Provider capabilities"/);
  assert.match(providers, /<SpeechConnection\b/);
  assert.match(providers, /<SwitchModelList\b/);
  assert.match(providers, /<ModelPicker\b|export function ModelPicker\(/);
  assert.match(providers, /\/api\/v1\/models/);
  assert.match(providers, /\/api\/v1\/tts/);
  assert.match(providers, /\/api\/v1\/tasks/);
  assert.match(tools, /\/api\/v1\/instructions/);
  assert.match(tools, /\/api\/v1\/usage/);
  assert.match(tools, /\/api\/v1\/usage\/pricing/);
  assert.match(tools, /Save instructions/);
  assert.match(tools, /Recent requests/);
  assert.match(tools, /Reset rate/);
});
