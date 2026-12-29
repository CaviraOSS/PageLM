import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-models-'));
let models, generate, server, port, fetch_impl, hits = [];

const listen = () => new Promise(resolve => {
  server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(); });
});

before(async () => {
  process.chdir(dir);
  mkdirSync(join(dir, 'storage'), { recursive: true });
  writeFileSync(join(dir, 'models.config.json'), JSON.stringify({
    models: ['config-global'],
    providers: { openai: { models: ['config-openai'] }, ollama: ['config-ollama'] }
  }));
  models = await import('../dist/modules/llm/models.js');
  ({ generate } = await import('../dist/modules/llm/index.js'));
  hits = [];
  server = createServer((req, res) => {
    hits.push({ url: req.url, auth: req.headers.authorization });
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'gpt-live-a' }, { id: 'gpt-live-b' }, { id: 'gpt-live-a' }] }));
      return;
    }
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'llama-live' }, { name: 'qwen-live' }] }));
      return;
    }
    if (req.url === '/model/info') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ model_name: 'proxy-chat', model_info: { mode: 'chat' } }, { model_name: 'proxy-embed', model_info: { mode: 'embedding' } }] }));
      return;
    }
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'proxy-fallback' }] }));
      return;
    }
    res.writeHead(404); res.end();
  });
  await listen();
});
after(() => {
  server?.closeAllConnections?.();
  server?.close();
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('discovers models from OpenAI-compatible, Ollama and LiteLLM endpoints', async () => {
  const openai_env = {
    LLM_PROVIDER: 'openai',
    OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`,
    OPENAI_API_KEY: 'openai-key',
    LLM_MANUAL_MODELS: 'manual-global',
    OPENAI_MANUAL_MODELS: 'manual-openai',
    MODEL_CONFIG_PATH: join(dir, 'models.config.json')
  };
  const openai = await models.list_models('openai', openai_env);
  assert.equal(openai.provider, 'openai');
  assert.equal(openai.remoteError, null);
  assert.ok(openai.models.some(model => model.id === 'gpt-live-a' && model.source === 'provider'));
  assert.ok(openai.models.some(model => model.id === 'manual-openai' && model.source === 'manual'));
  assert.ok(hits.some(hit => hit.url === '/v1/models' && hit.auth === 'Bearer openai-key'));
  assert.ok(openai.models.some(model => model.id === 'manual-global' && model.source === 'configured'));
  assert.ok(openai.models.some(model => model.id === 'config-openai' && model.source === 'configured'));
  assert.ok(openai.models.some(model => model.id === 'gpt-4o-mini' && model.source === 'configured'));
  assert.equal(openai.models.filter(model => model.id === 'gpt-live-a').length, 1);

  const ollama = await models.list_models('ollama', {
    OLLAMA_BASE_URL: `http://127.0.0.1:${port}`,
    OLLAMA_MANUAL_MODELS: 'manual-ollama',
    MODEL_CONFIG_PATH: join(dir, 'models.config.json')
  });
  assert.ok(ollama.models.some(model => model.id === 'llama-live' && model.source === 'provider'));
  assert.ok(ollama.models.some(model => model.id === 'manual-ollama' && model.source === 'manual'));
  assert.ok(ollama.models.some(model => model.id === 'config-ollama' && model.source === 'configured'));

  const litellm = await models.list_models('litellm', {
    LITELLM_BASE_URL: `http://127.0.0.1:${port}`,
    MODEL_CONFIG_PATH: join(dir, 'models.config.json')
  });
  assert.ok(litellm.models.some(model => model.id === 'proxy-chat' && model.source === 'provider'));
  assert.equal(litellm.remoteError, null);

  await assert.rejects(models.list_models('not-a-provider', {}), err => err.status === 400 && /unsupported/i.test(err.message));
});

test('discovers Claude and Gemini models through their native endpoints', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), headers: options.headers || {} });
    if (String(url).startsWith('https://api.anthropic.com/v1/models')) {
      assert.equal(options.headers['x-api-key'], 'claude-key');
      assert.equal(options.headers['anthropic-version'], '2023-06-01');
      return new Response(JSON.stringify({ data: [{ id: 'claude-live', display_name: 'Claude Live' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url).startsWith('https://generativelanguage.googleapis.com/v1beta/models')) {
      assert.equal(options.headers['x-goog-api-key'], 'gemini-key');
      return new Response(JSON.stringify({ models: [
        { name: 'models/gemini-live', displayName: 'Gemini Live', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embed', supportedGenerationMethods: ['embedContent'] }
      ] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  try {
    const claude = await models.list_models('claude', { ANTHROPIC_API_KEY: 'claude-key' });
    assert.equal(claude.remoteError, null);
    assert.ok(claude.models.some(model => model.id === 'claude-live' && model.name === 'Claude Live' && model.source === 'provider'));
    const gemini = await models.list_models('gemini', { GEMINI_API_KEY: 'gemini-key' });
    assert.equal(gemini.remoteError, null);
    assert.ok(gemini.models.some(model => model.id === 'gemini-live' && model.source === 'provider'));
    assert.ok(!gemini.models.some(model => model.id === 'gemini-embed'));
  } finally { globalThis.fetch = original; }
  await assert.rejects(models.list_models('openai', { OPENAI_API_KEY: 'x', OPENAI_BASE_URL: 'http://example.com/v1' }), /invalid model url/);
});

test('manual models and selected model persist in config state and drive generation', async () => {
  const from_env = models.provider_summaries({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'x', OPENAI_MODEL: 'env-model' });
  assert.equal(from_env.activeProvider, 'openai');
  assert.equal(from_env.activeModel, 'env-model');
  const runtime = models.select_model('openai', 'gpt-live-b', { OPENAI_API_KEY: 'test-key' });
  assert.equal(runtime.provider, 'openai');
  assert.equal(runtime.model, 'gpt-live-b');
  assert.equal(models.runtime_state().model, 'gpt-live-b');

  const added = models.add_manual_model('openai', 'custom-model');
  assert.deepEqual(added, ['custom-model']);
  const custom = await models.list_models('openai', {
    OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`, MODEL_CONFIG_PATH: join(dir, 'models.config.json')
  });
  assert.ok(custom.models.some(model => model.id === 'custom-model' && model.source === 'manual'));
  assert.equal(custom.activeModel, 'gpt-live-b');
  assert.equal(custom.activeProvider, true);

  const removed = models.remove_manual_model('openai', 'custom-model');
  assert.deepEqual(removed, []);
  assert.throws(() => models.add_manual_model('openai', ''), err => err.status === 400);
  assert.throws(() => models.add_manual_model('openai', 'x'.repeat(201)), err => err.status === 400);
  assert.throws(() => models.select_model('openai', ''), err => err.status === 400);
  assert.throws(() => models.select_model('missing', 'model'), err => err.status === 400);

  // Manual API survives invalid remote endpoint.
  const offline = await models.list_models('openai', {
    OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'http://127.0.0.1:1/v1',
    OPENAI_MANUAL_MODELS: 'offline-manual', MODEL_CONFIG_PATH: join(dir, 'models.config.json')
  });
  assert.ok(offline.remoteError);
  assert.ok(offline.models.some(model => model.id === 'offline-manual' && model.source === 'manual'));

  const previous = { key: process.env.OPENAI_API_KEY, provider: process.env.LLM_PROVIDER, base: process.env.OPENAI_BASE_URL };
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${port}/v1`;
  delete process.env.LLM_PROVIDER;
  const original = globalThis.fetch;
  let request_body;
  globalThis.fetch = async (url, options = {}) => {
    request_body = JSON.parse(options.body);
    assert.equal(String(url), `http://127.0.0.1:${port}/v1/chat/completions`);
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    assert.equal(await generate('prompt', 'topic'), 'ok');
    assert.equal(request_body.model, 'gpt-live-b');
    // Explicit env objects are never overridden by saved website selection.
    await generate('prompt', 'topic', { ...process.env, LLM_PROVIDER: 'openai', OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`, OPENAI_API_KEY: 'test-key', OPENAI_MODEL: 'explicit-model' });
    assert.equal(request_body.model, 'explicit-model');
  } finally {
    globalThis.fetch = original;
    for (const [name, value] of [['OPENAI_API_KEY', previous.key], ['LLM_PROVIDER', previous.provider], ['OPENAI_BASE_URL', previous.base]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  const summaries = models.provider_summaries({ OPENAI_API_KEY: 'test-key' });
  assert.equal(summaries.activeProvider, 'openai');
  assert.equal(summaries.activeModel, 'gpt-live-b');
  assert.ok(summaries.providers.some(provider => provider.id === 'leaflow'));
  const openai = summaries.providers.find(provider => provider.id === 'openai');
  assert.equal(openai.configured, true);
  assert.equal(openai.keyRequired, true);
  assert.match(openai.logo, /^\/provider-logos\/openai\.svg$/);
  assert.match(openai.accent, /^#[0-9a-f]{6}$/i);
  assert.equal(summaries.providers.find(provider => provider.id === 'gemini').configured, false);
});

test('website and docs wire provider model discovery with manual fallback', () => {
  const live = readFileSync(join(root, 'src', 'app', '(workspace)', '_runtime', 'live.js'), 'utf8');
  const app = readFileSync(join(root, 'src', 'app', '(workspace)', '_runtime', 'app.js'), 'utf8');
  const css = readFileSync(join(root, 'public', 'assets', 'workspace', 'style.css'), 'utf8');
  const env = readFileSync(join(root, '.env.example'), 'utf8');
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const route = readFileSync(join(root, 'src', 'app', 'api', 'v1', 'models', 'route.ts'), 'utf8');
  const manual_route = readFileSync(join(root, 'src', 'app', 'api', 'v1', 'models', 'manual', 'route.ts'), 'utf8');
  for (const needle of ['/api/v1/models', 'liveModelManualForm', 'views.models', 'model-provider', 'data-model-action', 'data-model-switcher', 'modelPicker', 'data-settings-tab', 'liveSettingsProviderForm', 'liveSettingsManualForm', 'data-settings-model-action']) {
    assert.ok(live.includes(needle), `live.js should include ${needle}`);
  }
  for (const needle of ["['models'", "'models'", 'models']) assert.ok(app.includes(needle));
  assert.match(css, /^\/\*! tailwindcss v4/);
  for (const token of ['models-grid', 'model-list', 'model-source', 'model-picker-panel']) {
    assert.match(live, new RegExp(`class="[^"]*\\b${token}\\b[^"]*#tw-sheet-`), token);
  }
  assert.match(app, /setAttribute\('data-dialog',type\)/);
  assert.match(live, /data-settings-tab=/);
  assert.match(css, /data-settings-tab/);
  assert.match(readme, /Settings → AI providers/);
  assert.match(readme, /chat composer/);
  assert.match(env, /LLM_MANUAL_MODELS/);
  assert.match(env, /MODEL_CONFIG_PATH/);
  assert.match(readme, /api\/v1\/models/);
  assert.match(readme, /models\.config\.json/);
  assert.match(route, /allowed\(req\)/);
  assert.match(manual_route, /allowed\(req\)/);
  assert.match(manual_route, /export async function DELETE/);
});
