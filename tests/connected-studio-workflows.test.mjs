import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { water_cycle } from './fixtures/smartnotes-water-cycle.mjs';
import { buildStudioScopeQuery, parseStudioScopeQuery, STUDIO_SOURCE_WORKFLOWS } from '../src/app/(workspace)/_components/routes.ts';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-connected-studio-'));
let server, provider, origin, wdb, sqlite;
const llmRequests = [];

const listen = async srv => {
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  return srv.address().port;
};

const mindmapFixture = {
  topic: 'Reversible heat engines',
  summary: 'Carnot cycles bound heat-engine efficiency while entropy tracks irreversibility.',
  branches: [
    { title: 'Carnot efficiency limit', description: 'Maximum work fraction between hot and cold reservoirs.' },
    { title: 'Isothermal heat transfer', description: 'Heat enters and leaves at constant reservoir temperatures.' },
    { title: 'Adiabatic expansion', description: 'Reversible temperature change without heat exchange.' },
    { title: 'Entropy balance', description: 'Total entropy stays constant only for reversible cycles.' },
  ],
  citationIds: ['E01', 'E02', 'E99'],
};

const flashcardFixture = {
  cards: Array.from({ length: 10 }, (_, i) => ({
    question: `Thermodynamics recall question ${i + 1}: how does reversible entropy behave?`,
    answer: `In step ${i + 1}, net entropy change of system plus reservoirs equals zero for a reversible cycle.`,
  })),
};

const smartnotesFixture = {
  ...water_cycle,
  title: 'Reversible heat engines and entropy',
  subtitle: 'Carnot bounds and second-law reasoning from selected notebook sources',
};

before(async () => {
  mkdirSync(join(dir, 'storage'), { recursive: true });
  process.chdir(dir);
  wdb = await import('../dist/modules/workspace/db.js');
  sqlite = await import('../dist/modules/db/sqlite.js');
  for (const name of ['.next', 'node_modules', 'public', 'src', 'dist']) {
    symlinkSync(join(root, name), join(dir, name));
  }

  provider = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'fixture-studio-model' }] }));
      return;
    }
    if (req.method !== 'POST' || req.url !== '/api/chat') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{}');
      return;
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw);
    const system = payload.messages?.find(m => m.role === 'system')?.content ?? '';
    const user = payload.messages?.at(-1)?.content ?? '';
    llmRequests.push({ system, user, model: payload.model });

    let reply;
    if (/^Create an accurate study mind map/i.test(system)) {
      reply = mindmapFixture;
    } else if (/10 to 15 distinct cards/i.test(system)) {
      reply = flashcardFixture;
    } else {
      reply = smartnotesFixture;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      message: { content: JSON.stringify(reply) },
      done: true,
      prompt_eval_count: 80,
      eval_count: 120,
    }));
  });

  const modelPort = await listen(provider);
  const probe = createServer();
  const appPort = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  origin = `http://127.0.0.1:${appPort}`;

  const cleanEnv = { ...process.env };
  for (const key of Object.keys(cleanEnv)) {
    if (/^(?:OPENAI_|ANTHROPIC_|GEMINI_|GOOGLE_|MISTRAL_|GROQ_|DEEPSEEK_|OPENROUTER_|XAI_|AZURE_|TOGETHER_|FIREWORKS_|COHERE_|PERPLEXITY_)/i.test(key)) {
      delete cleanEnv[key];
    }
  }
  server = spawn(process.execPath, [join(root, 'next-server.mjs')], {
    cwd: dir,
    env: {
      ...cleanEnv,
      APP_PORT: String(appPort),
      PUBLIC_APP_HOST: '',
      WEB_RESEARCH: 'off',
      LLM_PROVIDER: 'ollama',
      OLLAMA_BASE_URL: `http://127.0.0.1:${modelPort}`,
      OLLAMA_MODEL: 'fixture-studio-model',
      EMB_PROVIDER: 'none',
      PAGELM_CHROME_PATH: join(dir, 'no-browser'),
    },
    stdio: 'ignore',
  });

  let ready = false;
  for (let i = 0; i < 600 && server.exitCode === null; i++) {
    try {
      const r = await fetch(`${origin}/api/v1/notebooks`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(ready, 'isolated Next server should start');
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  if (provider) {
    await new Promise(resolve => { provider.close(resolve); provider.closeAllConnections(); });
  }
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const openSession = async () => {
  const res = await fetch(`${origin}/api/v1/notebooks`);
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^fubelt\.ss=/);
  const call = async (path, init = {}) => {
    const headers = { origin, cookie, ...(init.headers || {}) };
    let body = init.body;
    if (init.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(init.json);
    }
    const method = init.method || (body !== undefined ? 'POST' : 'GET');
    const response = await fetch(`${origin}${path}`, { ...init, method, headers, body });
    const ct = response.headers.get('content-type') || '';
    const parsed = ct.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, body: parsed };
  };
  const wsStream = async path => {
    const ws = new WebSocket(origin.replace('http', 'ws') + path, { headers: { origin, cookie } });
    const events = [];
    ws.on('message', data => events.push(JSON.parse(String(data))));
    await once(ws, 'close');
    return events;
  };
  return { cookie, call, wsStream, owner: sqlite.owner_key(cookie.slice('fubelt.ss='.length)) };
};

const uploadTextSource = async (user, notebookId, filename, text) => {
  const form = new FormData();
  form.append('notebookId', notebookId);
  form.append('file', new Blob([text], { type: 'text/plain' }), filename);
  const res = await user.call('/api/v1/sources', { body: form });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.source;
};

test('SmartNotes, Mind map, and Flashcards reject foreign, archived, removed, unlinked, unready, and forged scopes before any provider call', async () => {
  const alice = await openSession();
  const mallory = await openSession();
  assert.notEqual(alice.owner, mallory.owner);

  const nbActive = (await alice.call('/api/v1/notebooks', { json: { title: 'Physics I', subject: 'Physics' } })).body.notebook;
  const nbOther = (await alice.call('/api/v1/notebooks', { json: { title: 'Chemistry I', subject: 'Chemistry' } })).body.notebook;
  const nbArchived = (await alice.call('/api/v1/notebooks', { json: { title: 'Archived Bio', subject: 'Biology' } })).body.notebook;
  const nbForeign = (await mallory.call('/api/v1/notebooks', { json: { title: 'Mallory Vault', subject: 'Private' } })).body.notebook;

  const readySrc = await uploadTextSource(alice, nbActive.id, 'mechanics.txt', 'Newtonian work-energy theorem and conservation laws.');
  const otherNbSrc = await uploadTextSource(alice, nbOther.id, 'stoichiometry.txt', 'Molar ratios in balanced chemical equations.');
  const unlinkedSrc = await uploadTextSource(alice, nbActive.id, 'temporary.txt', 'Temporary notes that will be unlinked.');
  const deletedSrc = await uploadTextSource(alice, nbActive.id, 'deleted.txt', 'Notes that will be deleted before generation.');
  const pendingSrc = await uploadTextSource(alice, nbActive.id, 'pending.txt', 'Source whose extraction state is pending.');
  const archivedSrc = await uploadTextSource(alice, nbArchived.id, 'archived-bio.txt', 'Mitosis phases in an archived notebook.');
  const foreignSrc = await uploadTextSource(mallory, nbForeign.id, 'mallory-secret.txt', 'Confidential Mallory source text.');

  assert.equal((await alice.call(`/api/v1/notebooks/${nbActive.id}/sources/${unlinkedSrc.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await alice.call(`/api/v1/sources/${deletedSrc.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await alice.call(`/api/v1/notebooks/${nbArchived.id}`, { method: 'PATCH', json: { archived: true } })).status, 200);
  wdb.with_workspace_db(db => db.prepare("UPDATE library_sources SET state = 'pending' WHERE owner = ? AND id = ?").run(alice.owner, pendingSrc.id));

  const beforeCalls = llmRequests.length;

  const generators = [
    ['mindmap', scope => alice.call('/mindmap', { json: { topic: 'Work and energy', scope } })],
    ['flashcards', scope => alice.call('/flashcards/generate', { json: { topic: 'Work and energy', scope } })],
    ['smartnotes', scope => alice.call('/smartnotes', { json: { topic: 'Work and energy', illustrations: false, scope } })],
  ];

  const badScopes = [
    ['foreign notebook', { notebookId: nbForeign.id, sourceIds: [] }, 404],
    ['missing notebook', { notebookId: randomUUID(), sourceIds: [] }, 404],
    ['foreign source in owned notebook', { notebookId: nbActive.id, sourceIds: [foreignSrc.id] }, 404],
    ['source from another owned notebook', { notebookId: nbActive.id, sourceIds: [otherNbSrc.id] }, 404],
    ['unlinked source', { notebookId: nbActive.id, sourceIds: [readySrc.id, unlinkedSrc.id] }, 404],
    ['deleted source', { notebookId: nbActive.id, sourceIds: [deletedSrc.id] }, 404],
    ['non-ready pending source', { notebookId: nbActive.id, sourceIds: [pendingSrc.id] }, 404],
    ['archived notebook', { notebookId: nbArchived.id, sourceIds: [archivedSrc.id] }, 409],
    ['duplicate sourceIds', { notebookId: nbActive.id, sourceIds: [readySrc.id, readySrc.id] }, 400],
  ];

  for (const [toolName, invoke] of generators) {
    for (const [label, scope, expectedStatus] of badScopes) {
      const res = await invoke(scope);
      assert.equal(res.status, expectedStatus, `${toolName} should reject ${label} with ${expectedStatus}, got ${res.status}: ${JSON.stringify(res.body)}`);
    }
  }

  // Client-forged owner property in request body is strictly rejected (400)
  assert.equal((await alice.call('/mindmap', { json: { topic: 'Work', owner: mallory.owner, scope: { notebookId: nbActive.id } } })).status, 400);
  assert.equal((await alice.call('/flashcards/generate', { json: { topic: 'Work', owner: mallory.owner, scope: { notebookId: nbActive.id } } })).status, 400);
  assert.equal((await alice.call('/smartnotes', { json: { topic: 'Work', owner: mallory.owner, scope: { notebookId: nbActive.id } } })).status, 400);

  assert.equal(llmRequests.length, beforeCalls, 'no LLM calls or spend may occur for any rejected scope or navigation');
});

test('reviewed notebook source selection carries through to SmartNotes, Mind map, and Flashcards saved artifact provenance', { timeout: 45000 }, async () => {
  const student = await openSession();
  const thermo = (await student.call('/api/v1/notebooks', { json: { title: 'Thermodynamics', subject: 'Physics' } })).body.notebook;

  const srcCarnot = await uploadTextSource(
    student,
    thermo.id,
    'carnot-engine.txt',
    'A Carnot heat engine operates between Th and Tc with reversible isothermal and adiabatic processes. Efficiency eta = 1 - Tc/Th.',
  );
  const srcEntropy = await uploadTextSource(
    student,
    thermo.id,
    'entropy-second-law.md',
    'Clausius inequality shows dS >= dQ/T. Reversible cycles conserve total entropy of system and surroundings.',
  );
  const srcUnrelated = await uploadTextSource(
    student,
    thermo.id,
    'unrelated-optics-prism.txt',
    'Snell law n1 sin(theta1) = n2 sin(theta2) governs chromatic dispersion inside a crown glass prism.',
  );

  // Save per-notebook guidance (update srcEntropy twice so instructionsRev === 2)
  assert.equal(
    (await student.call(`/api/v1/notebooks/${thermo.id}/sources/${srcCarnot.id}`, {
      method: 'PUT',
      json: { instructions: 'Highlight Carnot temperature bounds', instructionsRev: 1 },
    })).status,
    200,
  );
  assert.equal(
    (await student.call(`/api/v1/notebooks/${thermo.id}/sources/${srcEntropy.id}`, {
      method: 'PUT',
      json: { instructions: 'Draft one', instructionsRev: 1 },
    })).status,
    200,
  );
  assert.equal(
    (await student.call(`/api/v1/notebooks/${thermo.id}/sources/${srcEntropy.id}`, {
      method: 'PUT',
      json: { instructions: 'Contrast reversible and irreversible entropy changes', instructionsRev: 2 },
    })).status,
    200,
  );

  // Simulate notebook handoff URL -> review modification before generation:
  // Initial notebook selection had [srcCarnot, srcUnrelated]; during review user drops srcUnrelated and orders [srcEntropy, srcCarnot].
  const initialQuery = buildStudioScopeQuery({ notebookId: thermo.id, sourceIds: [srcCarnot.id, srcUnrelated.id] });
  const parsedHandoff = parseStudioScopeQuery(initialQuery);
  assert.equal(parsedHandoff.notebookId, thermo.id);
  assert.deepEqual(parsedHandoff.sourceIds, [srcCarnot.id, srcUnrelated.id]);

  const reviewedScope = {
    notebookId: parsedHandoff.notebookId,
    sourceIds: [srcEntropy.id, srcCarnot.id],
  };

  // 1. Mind map generation with reviewedScope
  const mindmapStartCalls = llmRequests.length;
  const mapRes = await student.call('/mindmap', {
    json: { topic: 'Reversible heat engines', scope: reviewedScope },
  });
  assert.equal(mapRes.status, 200, JSON.stringify(mapRes.body));
  assert.ok(mapRes.body.artifactId);
  const mindmapPrompt = llmRequests[mindmapStartCalls];
  assert.match(mindmapPrompt.system, /entropy-second-law\.md/);
  assert.match(mindmapPrompt.system, /carnot-engine\.txt/);
  assert.match(mindmapPrompt.system, /Contrast reversible and irreversible entropy changes/);
  assert.match(mindmapPrompt.system, /Highlight Carnot temperature bounds/);
  assert.doesNotMatch(mindmapPrompt.system, /unrelated-optics-prism|Snell law/i);

  // 2. Flashcards generation with reviewedScope
  const fcStartCalls = llmRequests.length;
  const fcStart = await student.call('/flashcards/generate', {
    json: { topic: 'Reversible heat engines', scope: reviewedScope },
  });
  assert.equal(fcStart.status, 202, JSON.stringify(fcStart.body));
  const fcEvents = await student.wsStream(fcStart.body.stream);
  const fcDone = fcEvents.find(e => e.type === 'flashcards');
  assert.ok(fcDone?.artifactId, JSON.stringify(fcEvents));
  const fcPrompt = llmRequests[fcStartCalls];
  assert.match(fcPrompt.system, /entropy-second-law\.md/);
  assert.match(fcPrompt.system, /carnot-engine\.txt/);
  assert.doesNotMatch(fcPrompt.system, /unrelated-optics-prism|Snell law/i);

  // 3. SmartNotes generation with reviewedScope
  const snStartCalls = llmRequests.length;
  const snStart = await student.call('/smartnotes', {
    json: { topic: 'Reversible heat engines', illustrations: false, scope: reviewedScope },
  });
  assert.equal(snStart.status, 202, JSON.stringify(snStart.body));
  const snEvents = await student.wsStream(snStart.body.stream);
  const snFile = snEvents.find(e => e.type === 'file');
  assert.ok(snFile?.artifactId, JSON.stringify(snEvents));
  const snPrompt = llmRequests[snStartCalls];
  assert.match(snPrompt.system, /entropy-second-law\.md/);
  assert.match(snPrompt.system, /carnot-engine\.txt/);
  assert.doesNotMatch(snPrompt.system, /unrelated-optics-prism|Snell law/i);

  // Verify saved artifact provenance for all three generated artifacts
  const expectedSources = [
    [srcEntropy.id, 'entropy-second-law.md', 1, 3, true],
    [srcCarnot.id, 'carnot-engine.txt', 1, 2, true],
  ];

  for (const [kind, artifactId] of [
    ['mindmap', mapRes.body.artifactId],
    ['flashcards', fcDone.artifactId],
    ['smartnotes', snFile.artifactId],
  ]) {
    const detailRes = await student.call(`/api/v1/artifacts/${artifactId}`);
    assert.equal(detailRes.status, 200);
    const artifact = detailRes.body.artifact;
    assert.equal(artifact.kind, kind);
    assert.equal(artifact.notebookId, thermo.id);
    assert.equal(artifact.provenance, 'recorded');
    assert.deepEqual(
      artifact.sources.map(s => [s.id, s.filename, s.revision, s.instructionsRev, s.available]),
      expectedSources,
      `${kind} artifact must record exact reviewed source order and instruction revisions`,
    );
  }

  // Mind map verified citations include only selected sources (fabricated E99 dropped)
  const mapDetail = (await student.call(`/api/v1/artifacts/${mapRes.body.artifactId}`)).body.artifact;
  assert.ok(mapDetail.citations.length >= 1);
  assert.ok(mapDetail.citations.every(c => c.sourceId === srcEntropy.id || c.sourceId === srcCarnot.id));

  // Unlinking one source marks it unavailable in provenance while preserving recorded provenance history
  assert.equal((await student.call(`/api/v1/notebooks/${thermo.id}/sources/${srcCarnot.id}`, { method: 'DELETE' })).status, 200);
  for (const artifactId of [mapRes.body.artifactId, fcDone.artifactId, snFile.artifactId]) {
    const afterUnlink = (await student.call(`/api/v1/artifacts/${artifactId}`)).body.artifact;
    assert.deepEqual(
      afterUnlink.sources.map(s => [s.id, s.available]),
      [
        [srcEntropy.id, true],
        [srcCarnot.id, false],
      ],
    );
  }

  // Learning / concept scores remain completely unaltered by Studio workflow navigation & generation
  const progressRes = await student.call(`/api/v1/notebooks/${thermo.id}/progress`);
  assert.equal(progressRes.status, 200);
  assert.deepEqual(progressRes.body.concepts, []);
  assert.equal(progressRes.body.scored.total, 0);
});

test('Notebook detail and SourcePicker wire explicit non-generating Studio review workflows with safe reconciliation', () => {
  const notebookDetail = readFileSync(join(root, 'src/app/(workspace)/workspace/notebooks/NotebookDetailPage.tsx'), 'utf8');
  const sourcePicker = readFileSync(join(root, 'src/app/(workspace)/_components/SourcePicker.tsx'), 'utf8');
  const useSourceScope = readFileSync(join(root, 'src/app/(workspace)/_components/useSourceScope.ts'), 'utf8');

  assert.equal(STUDIO_SOURCE_WORKFLOWS.length, 3);
  assert.match(notebookDetail, /STUDIO_SOURCE_WORKFLOWS/);
  assert.match(notebookDetail, /buildStudioScopeQuery/);
  assert.match(notebookDetail, /data-nb-studio-workflows/);
  assert.match(notebookDetail, /data-nb-open-studio/);
  // Must never trigger generation from NotebookDetailPage
  assert.doesNotMatch(notebookDetail, new RegExp('startNotesJob|generateFlashcards|/flashcards/generate|/mindmap|/smartnotes'));

  // useSourceScope and SourcePicker reconcile URL scope against server notebook sources
  assert.match(useSourceScope, /parseStudioScopeQuery/);
  assert.match(sourcePicker, /onNotebookUnavailable/);
  assert.match(sourcePicker, /onReconcileSources/);
  assert.match(sourcePicker, /data-source-picker-notice/);
});
