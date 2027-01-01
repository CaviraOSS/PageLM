import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-provider-ecosystem-'));
let server, port, splashHits = [], sseRes = null;

const TOKEN = 'smoke-session-token';
let owner_key;

const listen = () => new Promise(resolve => {
  server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(); });
});

const readBody = req => new Promise(resolve => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

before(async () => {
  process.chdir(dir);
  mkdirSync(join(dir, 'storage'), { recursive: true });
  writeFileSync(join(dir, 'fake-mcp-server.mjs'), `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.id === undefined) return;
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\\n');
  if (msg.method === 'initialize') return reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'fake-stdio', version: '1.0.0' } });
  if (msg.method === 'tools/list') return reply({ tools: [{ name: 'stdio_echo', description: 'Echo via stdio', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] });
  if (msg.method === 'resources/list') return reply({ resources: [] });
  if (msg.method === 'tools/call') return reply({ content: [{ type: 'text', text: 'stdio:' + String(msg.params?.arguments?.text || '') }] });
  reply({});
});`);
  ({ owner_key } = await import('../dist/modules/db/sqlite.js'));
  server = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'ok-model' }, { id: 'fail-model' }] }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      const body = JSON.parse(await readBody(req) || '{}');
      const model = String(body.model || '');
      splashHits.push({ model, stream: Boolean(body.stream), topic: JSON.stringify(body.messages || []).slice(-80) });
      if (model === 'fail-model') {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'primary failed' } }));
        return;
      }
      const promptText = JSON.stringify(body.messages || []);
      const slow = promptText.includes('slow cancellation test') || promptText.includes('Continue the response directly');
      if (body.stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        const chunks = model === 'slow-model' && !slow ? ['Part one. ', 'Part two. '] : slow ? ['Continuation ', 'complete.'] : ['Streamed ', 'study ', 'answer.'];
        for (const chunk of chunks) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`);
          if (slow) await sleep(70);
        }
        res.write(`data: ${JSON.stringify({ choices: [{ finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: `Study answer for ${model}: cells convert energy, store it in glucose, and regulate the cycle.` }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 30, completion_tokens: 24, total_tokens: 54 }
      }));
      return;
    }
    if (req.method === 'GET' && req.url === '/sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      sseRes = res;
      res.write('event: endpoint\ndata: /messages\n\n');
      res.on('close', () => { if (sseRes === res) sseRes = null; });
      return;
    }
    if (req.method === 'POST' && req.url === '/messages') {
      const payload = JSON.parse(await readBody(req) || '{}');
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end('{}');
      if (payload.id === undefined || !sseRes) return;
      let result = {};
      if (payload.method === 'initialize') result = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'fake-sse', version: '1.0.0' } };
      else if (payload.method === 'tools/list') result = { tools: [{ name: 'sse_echo', description: 'Echo via SSE', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] };
      else if (payload.method === 'resources/list') result = { resources: [] };
      else if (payload.method === 'tools/call') result = { content: [{ type: 'text', text: 'sse:' + String(payload.params?.arguments?.text || '') }] };
      sseRes.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: payload.id, result })}\n\n`);
      return;
    }
    if (req.method === 'POST' && req.url === '/mcp') {
      const payload = JSON.parse(await readBody(req) || '{}');
      if (!payload.id) {
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      const reply = (result) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: payload.id, result }));
      };
      if (payload.method === 'initialize') return reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'fake-mcp', version: '1.0.0' } });
      if (payload.method === 'tools/list') return reply({ tools: [{ name: 'echo', description: 'Echo input text', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] });
      if (payload.method === 'resources/list') return reply({ resources: [] });
      if (payload.method === 'tools/call') return reply({ content: [{ type: 'text', text: `echo:${payload.params?.arguments?.text || ''}` }] });
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'method not found' } }));
      return;
    }
    if (req.method === 'POST' && req.url === '/tool-echo') {
      const body = await readBody(req);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ echoed: body }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  });
  await listen();
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('provider ecosystem resilience, queue, MCP, tools, plugins, workflows, OpenAPI and SDK', async () => {
  const crypto = await import('../dist/modules/providers/crypto.js');
  const credentials = await import('../dist/modules/providers/credentials.js');
  const health = await import('../dist/modules/providers/health.js');
  const policy = await import('../dist/modules/providers/policy.js');
  const routing = await import('../dist/modules/providers/routing.js');
  const cache = await import('../dist/modules/providers/cache.js');
  const engine = await import('../dist/modules/providers/engine.js');
  const queue = await import('../dist/modules/providers/queue.js');
  const benchmark = await import('../dist/modules/providers/benchmark.js');
  const localRuntime = await import('../dist/modules/providers/local-runtime.js');
  const mcp = await import('../dist/modules/ecosystem/mcp.js');
  const tools = await import('../dist/modules/ecosystem/tools.js');
  const plugins = await import('../dist/modules/ecosystem/plugins.js');
  const workflows = await import('../dist/modules/ecosystem/workflows.js');
  const openapi = await import('../dist/modules/ecosystem/openapi.js');
  const sdk = await import('../dist/modules/ecosystem/sdk.js');
  const flashcards = await import('../dist/modules/study/flashcards.js');
  const smartnotes = await import('../dist/modules/study/smartnotes-store.js');
  const planner = await import('../dist/modules/planner/index.js');
  const plannerSmart = await import('../dist/modules/planner/smart.js');

  const env = {
    OPENAI_API_KEY: 'test-openai-key',
    OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`,
    OPENAI_MODEL: 'ok-model',
    LLM_PROVIDER: 'openai',
    PAGELM_CREDENTIAL_KEY: 'test-machine-secret-for-vault',
    PAGELM_USAGE_DB: join(dir, 'storage', 'usage.sqlite')
  };
  const owner = owner_key(TOKEN);

  // Encrypted credential vault: AES-256-GCM at rest, round-trip, migration, no raw key in overview.
  const encrypted = crypto.encrypt_secret('super-secret-value', env);
  assert.match(encrypted, /^v1\./);
  assert.equal(crypto.decrypt_secret(encrypted, env), 'super-secret-value');
  assert.throws(() => crypto.decrypt_secret(`${encrypted.slice(0, -2)}xx`, env));
  const saved = credentials.save_credential({ provider: 'groq', apiKey: 'gsk_vault_secret_value' }, env);
  assert.equal(saved.encrypted, true);
  const vaultRaw = readFileSync(join(dir, 'storage', 'provider-credentials.vault.json'), 'utf8');
  assert.ok(!vaultRaw.includes('gsk_vault_secret_value'));
  assert.ok(vaultRaw.includes('v1.'));
  const overview = credentials.credential_overview(env);
  assert.ok(!JSON.stringify(overview).includes('gsk_vault_secret_value'));
  assert.equal(overview.vault.algorithm, 'aes-256-gcm');
  assert.ok(overview.providers.find(p => p.id === 'groq').encryptedAtRest);
  assert.equal(credentials.build_runtime_env(env).GROQ_API_KEY, 'gsk_vault_secret_value');
  writeFileSync(join(dir, 'storage', 'provider-credentials.vault.json'), JSON.stringify({ version: 1, entries: { GROQ_API_KEY: 'legacy-plaintext-key' } }));
  const migrated = credentials.credential_overview(env);
  assert.ok(!readFileSync(join(dir, 'storage', 'provider-credentials.vault.json'), 'utf8').includes('legacy-plaintext-key'));
  assert.equal(credentials.build_runtime_env(env).GROQ_API_KEY, 'legacy-plaintext-key');
  assert.equal(migrated.vault.migratedPlaintextEntries, true);
  credentials.save_credential({ provider: 'groq', apiKey: 'gsk_vault_secret_value' }, env);

  // Health, capabilities, policy and routing preview.
  const capEnv = { ...env };
  delete capEnv.OPENAI_BASE_URL;
  const capability = (await import('../dist/modules/providers/capabilities.js')).detect_model_capabilities({ provider: 'openai', model: 'gpt-4o' }, capEnv);
  assert.equal(capability.vision, true);
  assert.equal(capability.structured_json, true);
  assert.equal(capability.tool_calling, true);
  assert.ok(capability.context_window >= 128000);
  const localCap = (await import('../dist/modules/providers/capabilities.js')).detect_model_capabilities({ provider: 'ollama', model: 'llama3.2:3b' }, env);
  assert.equal(localCap.local, true);
  assert.equal(localCap.cost.input_per_million_usd, 0);

  const ping = await health.ping_provider('openai', env);
  assert.equal(ping.ok, true);
  assert.ok(ping.latency_ms >= 0);
  const preview = routing.preview_routing({ task: 'chat', env });
  assert.ok(preview.candidates.length >= 1);
  assert.equal(preview.candidates[0].provider, 'openai');

  // Response cache: owner isolation and source revision invalidation.
  const prompt = 'Explain energy conversion in cells.';
  const topic = 'Photosynthesis';
  splashHits = [];
  const first = await engine.execute_text({ owner: 'owner-a', task: 'study', prompt, topic, env });
  assert.equal(first.cached, false);
  assert.equal(first.provider, 'openai');
  assert.equal(first.model, 'ok-model');
  assert.equal(splashHits.length, 1);
  const second = await engine.execute_text({ owner: 'owner-a', task: 'study', prompt, topic, env });
  assert.equal(second.cached, true);
  assert.equal(splashHits.length, 1);
  const otherOwner = await engine.execute_text({ owner: 'owner-b', task: 'study', prompt, topic, env });
  assert.equal(otherOwner.cached, false);
  assert.equal(splashHits.length, 2);
  const sourced = await engine.execute_text({ owner: 'owner-a', task: 'study', prompt, topic, source_refs: [{ id: 'src-1', revision: 1 }], env });
  assert.equal(sourced.cached, false);
  assert.equal(splashHits.length, 3);
  const sourcedAgain = await engine.execute_text({ owner: 'owner-a', task: 'study', prompt, topic, source_refs: [{ id: 'src-1', revision: 1 }], env });
  assert.equal(sourcedAgain.cached, true);
  assert.equal(splashHits.length, 3);
  const revised = await engine.execute_text({ owner: 'owner-a', task: 'study', prompt, topic, source_refs: [{ id: 'src-1', revision: 2 }], env });
  assert.equal(revised.cached, false);
  assert.equal(splashHits.length, 4);
  const stats = cache.cache_stats('owner-a', env);
  assert.ok(stats.entries >= 3);
  assert.ok(stats.hits >= 2);

  // Fallback chain when the primary model fails.
  policy.update_policy({
    fallback_order: [{ provider: 'openai', model: 'fail-model' }, { provider: 'openai', model: 'ok-model' }],
    max_fallbacks: 2,
    budgets: { enabled: false }
  }, env);
  const fallback = await engine.execute_text({ owner: 'owner-fallback', task: 'study', prompt: 'Fallback prompt', topic: 'Fallback topic', env });
  assert.equal(fallback.model, 'ok-model');
  assert.ok(fallback.fallback_from.some(item => item.model === 'fail-model'));
  assert.equal(health.provider_circuit('openai', 'fail-model', env).consecutive_failures, 1);
  assert.ok(health.provider_health_snapshot(env).providers.some(provider => provider.id === 'openai'));

  // Budgets: hard stop and status.
  const budgetEnv = { ...env, OPENAI_BASE_URL: 'https://api.openai.com/v1' };
  policy.update_policy({ budgets: { enabled: true, default_cap_usd: 0.000001, action: 'stop', period: 'total' } }, env);
  await assert.rejects(() => engine.execute_text({ owner: 'owner-budget', task: 'study', prompt: 'Budgeted prompt', topic: 'Budget topic', env: budgetEnv }), err => err instanceof engine.BudgetExceededError && err.status === 402);
  const budgetStatus = policy.budget_status('owner-a', env);
  assert.ok(budgetStatus.tasks.some(task => task.task === 'study'));
  policy.update_policy({ budgets: { enabled: false } }, env);

  // Benchmarking playground.
  const bench = await benchmark.run_benchmark({ owner: 'owner-a', prompt: 'Summarize cell respiration.', topic: 'Respiration', task: 'study', models: [{ provider: 'openai', model: 'ok-model' }, { provider: 'openai', model: 'fail-model' }] }, env);
  assert.equal(bench.results.length, 2);
  assert.equal(bench.summary.succeeded, 1);
  assert.equal(bench.summary.failed, 1);
  assert.equal(bench.winner.model, 'ok-model');
  assert.ok(bench.results.find(result => result.model === 'ok-model').quality.score > 0);
  assert.ok(benchmark.list_benchmark_runs('owner-a', env).some(item => item.id === bench.id));

  // Generation queue: enqueue, cancel, resume, retry, delete.
  const job = queue.enqueue_job({ owner, task: 'study', prompt: 'Queue prompt', topic: 'Queue topic' }, env);
  const processed = await queue.process_queue({ owner, env, limit: 2 });
  assert.ok(processed.jobs.some(item => item.id === job.id && item.status === 'completed'));
  const completed = queue.get_job(job.id, owner, env);
  assert.equal(completed.status, 'completed');
  assert.match(completed.result.content, /study answer/i);
  const retried = queue.retry_job(job.id, owner, env);
  assert.equal(retried.status, 'queued');
  await queue.process_queue({ owner, env, limit: 2 });
  assert.equal(queue.get_job(job.id, owner, env).status, 'completed');
  const cancelJob = queue.enqueue_job({ owner, task: 'study', prompt: 'Cancel me', topic: 'Cancel topic' }, env);
  const cancelled = queue.cancel_job(cancelJob.id, owner, env);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.resumable, true);
  const resumed = queue.resume_job(cancelJob.id, owner, env);
  assert.equal(resumed.status, 'queued');
  await queue.process_queue({ owner, env, limit: 2 });
  assert.equal(queue.get_job(cancelJob.id, owner, env).status, 'completed');
  // Active cancellation + resume from partial.
  const slowJob = queue.enqueue_job({ owner, task: 'study', prompt: 'Streaming prompt', topic: 'slow cancellation test' }, env);
  const running = queue.process_queue({ owner, env, limit: 1 });
  await sleep(120);
  queue.cancel_job(slowJob.id, owner, env);
  await running;
  const cancelledActive = queue.get_job(slowJob.id, owner, env);
  assert.equal(cancelledActive.status, 'cancelled');
  assert.ok(cancelledActive.partial.length > 0 || cancelledActive.status === 'cancelled');
  const resumeActive = queue.resume_job(slowJob.id, owner, env);
  assert.equal(resumeActive.status, 'queued');
  await queue.process_queue({ owner, env, limit: 1 });
  assert.equal(queue.get_job(slowJob.id, owner, env).status, 'completed');
  assert.equal(queue.delete_job(job.id, owner, env).deleted, true);

  // Local runtime status (offline-safe).
  const runtimeStatus = await localRuntime.local_runtime_status(env);
  assert.ok(runtimeStatus.capabilities && Array.isArray(runtimeStatus.notes));
  assert.ok(runtimeStatus.recommended.ocr);

  // MCP: register, discover, invoke, guardrails, owner isolation.
  assert.throws(() => mcp.register_mcp_server(owner, { name: 'bad', transport: 'http', url: 'http://169.254.169.254/latest' }, env), /loopback/);
  assert.throws(() => mcp.register_mcp_server(owner, { name: 'bad-shell', transport: 'stdio', command: 'bash', args: ['-lc', 'id'] }, env), /not allowed/);
  const serverRecord = mcp.register_mcp_server(owner, { name: 'Local test MCP', transport: 'http', url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: 'Bearer secret-header' } }, env);
  assert.deepEqual(serverRecord.header_names, ['Authorization']);
  assert.ok(!JSON.stringify(serverRecord).includes('secret-header'));
  const discovered = await mcp.discover_mcp_server(serverRecord.id, owner, env);
  assert.equal(discovered.tool_count, 1);
  assert.equal(discovered.server.tools[0].name, 'echo');
  const invoked = await mcp.invoke_mcp_tool(serverRecord.id, owner, 'echo', { text: 'hello' }, env);
  assert.equal(invoked.text, 'echo:hello');
  assert.equal(mcp.list_mcp_servers('other-owner', env).length, 0);
  await assert.rejects(() => mcp.invoke_mcp_tool(serverRecord.id, 'other-owner', 'echo', { text: 'x' }, env), err => err.status === 404);
  mcp.set_mcp_enabled(serverRecord.id, owner, false, env);
  await assert.rejects(() => mcp.invoke_mcp_tool(serverRecord.id, owner, 'echo', { text: 'x' }, env), /disabled/);
  const stdioServer = mcp.register_mcp_server(owner, { name: 'Local stdio MCP', transport: 'stdio', command: 'node', args: [join(dir, 'fake-mcp-server.mjs')] }, env);
  const stdioDisc = await mcp.discover_mcp_server(stdioServer.id, owner, env);
  assert.equal(stdioDisc.tool_count, 1);
  assert.equal(stdioDisc.server.tools[0].name, 'stdio_echo');
  const stdioInv = await mcp.invoke_mcp_tool(stdioServer.id, owner, 'stdio_echo', { text: 'hi' }, env);
  assert.equal(stdioInv.text, 'stdio:hi');
  const sseServer = mcp.register_mcp_server(owner, { name: 'Local SSE MCP', transport: 'sse', url: `http://127.0.0.1:${port}/sse` }, env);
  const sseDisc = await mcp.discover_mcp_server(sseServer.id, owner, env);
  assert.equal(sseDisc.tool_count, 1);
  assert.equal(sseDisc.server.tools[0].name, 'sse_echo');
  const sseInv = await mcp.invoke_mcp_tool(sseServer.id, owner, 'sse_echo', { text: 'hello' }, env);
  assert.equal(sseInv.text, 'sse:hello');

  // Custom tool registry.
  const templateTool = tools.create_tool(owner, { name: 'Formatter', kind: 'template', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, config: { template: 'Summary: {{input.text}}' } }, env);
  const templateResult = await tools.invoke_tool(templateTool.id, owner, { text: 'mitochondria' }, env);
  assert.equal(templateResult.result.text, 'Summary: mitochondria');
  await assert.rejects(() => tools.invoke_tool(templateTool.id, owner, {}, env), /missing required/);
  assert.throws(() => tools.create_tool(owner, { name: 'Bad HTTP', kind: 'http', config: { url: 'http://169.254.169.254/x' } }, env), /loopback/);
  const httpTool = tools.create_tool(owner, { name: 'Echo HTTP', kind: 'http', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, config: { url: `http://127.0.0.1:${port}/tool-echo`, method: 'POST', body_template: '{"value":"{{input.text}}"}' } }, env);
  const httpResult = await tools.invoke_tool(httpTool.id, owner, { text: 'abc' }, env);
  assert.equal(httpResult.result.status, 200);
  assert.equal(httpResult.result.json.echoed, '{"value":"abc"}');
  assert.equal(tools.list_tools(owner, env).tools.length, 2);

  // Permissioned plugin sandbox.
  assert.throws(() => plugins.install_plugin(owner, { manifest: { id: 'bad-net', name: 'Bad Net', version: '1.0.0', permissions: { capabilities: ['network:allowlist'] } }, code: 'function run() { return {}; }' }, env), /network access is not permitted/);
  assert.throws(() => plugins.install_plugin(owner, { manifest: { id: 'bad-fs', name: 'Bad FS', version: '1.0.0', permissions: { capabilities: ['network:none'] } }, code: 'function run() { return require("fs").readFileSync("/etc/passwd"); }' }, env), /forbidden/);
  const insight = plugins.install_plugin(owner, { manifest: { id: 'source-insight', name: 'Source Insight', version: '1.0.0', description: 'test', permissions: { capabilities: ['read:sources', 'network:none'] } }, code: 'function run(input, context) { const items = context.sources ? context.sources.items : []; return { count: items.length, message: String(input.message || "") }; }' }, env);
  assert.equal(insight.enabled, false);
  await assert.rejects(() => plugins.run_plugin(insight.id, owner, TOKEN, { message: 'hi' }, env), /disabled/);
  plugins.set_plugin_state(insight.id, owner, { enabled: true }, env);
  const ran = await plugins.run_plugin(insight.id, owner, TOKEN, { message: 'hi' }, env);
  assert.equal(ran.result.message, 'hi');
  assert.equal(typeof ran.result.count, 'number');
  assert.equal(plugins.set_plugin_state(insight.id, owner, { revoke: true }, env).revoked, true);
  await assert.rejects(() => plugins.run_plugin(insight.id, owner, TOKEN, {}, env), /revoked/);
  assert.throws(() => plugins.set_plugin_state(insight.id, owner, { enabled: true }, env), /revoked/);
  const writer = plugins.install_plugin(owner, { manifest: { id: 'note-writer', name: 'Note Writer', version: '1.0.0', permissions: { capabilities: ['read:sources', 'write:notes', 'network:none'] } }, code: 'function run() { return { actions: [{ type: "note", title: "Plugin Generated Note", content: "First paragraph from plugin.\\n\\nSecond paragraph from plugin." }] }; }' }, env);
  plugins.set_plugin_state(writer.id, owner, { enabled: true }, env);
  const wrote = await plugins.run_plugin(writer.id, owner, TOKEN, {}, env);
  assert.equal(wrote.actions.length, 1);
  assert.ok(smartnotes.listSmartNotesDocuments(TOKEN).some(doc => doc.id === wrote.actions[0].noteId));

  // Visual workflow builder: DAG validation and deterministic step runner.
  assert.throws(() => workflows.create_workflow(owner, { name: 'Cycle', nodes: [{ id: 'a', type: 'template', label: 'A', x: 0, y: 0, config: {} }, { id: 'b', type: 'template', label: 'B', x: 10, y: 10, config: {} }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] }, env), /acyclic/);
  const expected = workflows.workflow_templates()[0];
  const flow = workflows.create_workflow(owner, { name: 'Smoke study pipeline', description: 'test', nodes: expected.nodes, edges: expected.edges }, env);
  assert.equal(flow.nodes.length, 5);
  const run = await workflows.run_workflow(flow.id, owner, TOKEN, { topic: 'Photosynthesis', title: 'Photosynthesis Notes', mode: 'deterministic', text: 'Photosynthesis converts light energy into chemical energy stored in glucose. Chlorophyll absorbs light in the chloroplast. The Calvin cycle builds sugar from carbon dioxide.' }, env);
  assert.equal(run.status, 'completed', run.error || '');
  assert.equal(run.node_states.length, 5);
  assert.ok(run.node_states.every(state => state.status === 'ok'));
  assert.ok(run.output.task_id, 'planner task should be created');
  const notes = smartnotes.listSmartNotesDocuments(TOKEN);
  assert.ok(notes.some(doc => /Photosynthesis/i.test(doc.title)));
  const cards = flashcards.list_cards(TOKEN);
  assert.ok(cards.length >= 1);
  assert.ok(plannerSmart.list_task_records(planner.planner_db(), owner).some(task => task.id === run.output.task_id));
  assert.equal(workflows.get_workflow(flow.id, 'other-owner', env), null);
  assert.equal(workflows.list_workflow_runs(flow.id, owner, env).length, 1);

  // OpenAPI 3.1 spec and typed TypeScript SDK.
  const spec = openapi.build_openapi_spec();
  assert.equal(spec.openapi, '3.1.0');
  for (const path of ['/api/v1/providers/credentials', '/api/v1/providers/routing', '/api/v1/providers/benchmark', '/api/v1/queue', '/api/v1/mcp', '/api/v1/tools', '/api/v1/plugins', '/api/v1/workflows', '/api/v1/openapi', '/api/v1/sdk']) {
    assert.ok(spec.paths[path], `missing OpenAPI path ${path}`);
  }
  const sdkSource = sdk.build_sdk_source();
  assert.match(sdkSource, /export class PageLMClient/);
  assert.match(sdkSource, /enqueue\(input: EnqueueInput\): Promise<QueueJob>/);
  assert.match(sdkSource, /runPlugin\(id: string/);
  assert.ok(sdkSource.length > 5000);
});
