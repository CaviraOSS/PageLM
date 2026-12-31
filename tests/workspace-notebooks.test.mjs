import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-notebooks-'));
let child, url;
let sources, notebooks, progress, wdb, contracts, learning, planner, sqlite;

const free_port = async () => {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

const upload_form = (fields, file) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) form.append(key, value);
  form.append('file', new Blob([file.data]), file.name);
  return form;
};

before(async () => {
  process.chdir(dir);
  sources = await import('../dist/modules/workspace/sources.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  progress = await import('../dist/modules/workspace/progress.js');
  wdb = await import('../dist/modules/workspace/db.js');
  contracts = await import('../dist/modules/workspace/contracts.js');
  learning = await import('../dist/modules/ai/learning.js');
  planner = await import('../dist/modules/planner/index.js');
  sqlite = await import('../dist/modules/db/sqlite.js');
  for (const name of ['.next', 'node_modules', 'src', 'public']) symlinkSync(join(root, name), join(dir, name));
  const port = await free_port();
  url = `http://127.0.0.1:${port}`;
  const env = { ...process.env, APP_PORT: String(port), PUBLIC_APP_HOST: '', WEB_RESEARCH: 'off', LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: 'http://127.0.0.1:9', TTS_PROVIDER: 'edge' };
  child = spawn(process.execPath, [join(root, 'next-server.mjs')], { cwd: dir, env, stdio: 'ignore' });
  let response;
  for (let i = 0; i < 1200 && !response && child.exitCode === null; i++) {
    try { response = await fetch(`${url}/api/v1/notebooks`); } catch { await new Promise(resolve => setTimeout(resolve, 50)); }
  }
  assert.ok(response, 'server should start');
});

after(async () => {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  if (child) await once(child, 'exit');
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

// Two real browser sessions against the live server; the owner key never leaves the server.
const session = async () => {
  const response = await fetch(`${url}/api/v1/notebooks`);
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^fubelt\.ss=/);
  const call = async (path, init = {}) => {
    const headers = { cookie, ...(init.headers || {}) };
    if (init.json !== undefined) { headers['content-type'] = 'application/json'; init = { ...init, body: JSON.stringify(init.json) }; }
    const method = init.method || (init.body ? 'POST' : 'GET');
    const res = await fetch(`${url}${path}`, { ...init, method, headers });
    let body = null;
    const type = res.headers.get('content-type') || '';
    body = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, body, headers: res.headers };
  };
  return { cookie, call, owner: sqlite.owner_key(cookie.slice('fubelt.ss='.length)) };
};

const insert_chat = (owner, title, at = Date.now()) => {
  const id = randomUUID();
  wdb.with_workspace_db(db => db.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)').run(id, owner, title, at));
  return id;
};

const attach = (owner, chatId, sourceId) => wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.attach_source_to_chat_in_tx(tx, owner, chatId, sourceId)));

const insert_task_file = (owner, { title, filename, mime, data }) => {
  const taskId = randomUUID(), fileId = randomUUID();
  const db = planner.planner_db();
  try {
    db.exec('begin immediate');
    db.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)').run(taskId, owner, new Date().toISOString(), JSON.stringify({ id: taskId, title, status: 'todo', dueAt: new Date().toISOString(), files: [{ id: fileId, taskId, filename, originalName: filename, mimeType: mime, size: data.length }] }));
    db.prepare('insert into task_files (id, task, data) values (?, ?, ?)').run(fileId, taskId, data);
    db.exec('commit');
  } finally { db.close(); }
  return { taskId, fileId };
};

const txt = (name, text) => ({ name, data: new TextEncoder().encode(text) });
const code_of = async (fn) => { try { await fn(); return 'ok'; } catch (err) { return err.code; } };

test('default notebook is created lazily, subject notebooks are owned, and foreign notebook IDs are 404 everywhere', async () => {
  const A = await session(), B = await session();
  assert.notEqual(A.owner, B.owner);

  const listed = await A.call('/api/v1/notebooks');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items.length, 1);
  const general = listed.body.items[0];
  assert.equal(general.title, 'General');
  assert.equal(general.isDefault, true);
  assert.equal(general.archivedAt, null);
  assert.equal(listed.body.nextCursor, null);

  const created = await A.call('/api/v1/notebooks', { json: { title: 'Thermodynamics', subject: 'Physics' } });
  assert.equal(created.status, 201);
  const physics = created.body.notebook;
  assert.equal(physics.title, 'Thermodynamics');
  assert.equal(physics.subject, 'Physics');
  assert.equal(physics.isDefault, false);
  assert.equal(created.body.chats, 0);
  const chemistry = (await A.call('/api/v1/notebooks', { json: { title: 'Organic', subject: 'Chemistry' } })).body.notebook;

  const invalid = await A.call('/api/v1/notebooks', { json: { title: '<script>x</script>', subject: 'Physics' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.ok, false);
  assert.equal((await A.call('/api/v1/notebooks', { json: { subject: 'Physics' } })).status, 400);
  assert.equal((await A.call('/api/v1/notebooks', { json: { title: 'x'.repeat(121), subject: 'p' } })).status, 400);
  assert.equal((await A.call('/api/v1/notebooks', { json: { title: 'ok', subject: 'p', owner: B.owner } })).status, 400);
  assert.equal((await A.call('/api/v1/notebooks', { method: 'DELETE' })).status, 405);

  const page1 = await A.call('/api/v1/notebooks?limit=2');
  assert.equal(page1.body.items.length, 2);
  assert.ok(page1.body.nextCursor);
  const page2 = await A.call(`/api/v1/notebooks?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor)}`);
  assert.equal(page2.body.items.length, 1);
  assert.equal(page2.body.nextCursor, null);
  assert.equal(new Set([...page1.body.items, ...page2.body.items].map(item => item.id)).size, 3);
  assert.equal((await A.call('/api/v1/notebooks?limit=101')).status, 400);
  assert.equal((await A.call('/api/v1/notebooks?cursor=zzz')).status, 400);

  const read = await A.call(`/api/v1/notebooks/${physics.id}`);
  assert.equal(read.status, 200);
  assert.equal(read.body.notebook.id, physics.id);
  assert.equal((await A.call('/api/v1/notebooks/not-a-uuid')).status, 404);

  // Owner B never sees or touches A's notebooks: list, read, patch, progress, chats, sources, link, move.
  const bList = await B.call('/api/v1/notebooks');
  assert.equal(bList.body.items.length, 1);
  assert.equal(bList.body.items[0].id !== general.id, true);
  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}`)).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}`, { method: 'PATCH', json: { title: 'hijack' } })).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}/progress`)).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}/chats`)).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}/sources`)).status, 404);
  const rename = await A.call(`/api/v1/notebooks/${physics.id}`, { method: 'PATCH', json: { title: 'Thermo II', subject: 'Physical Science' } });
  assert.equal(rename.status, 200);
  assert.equal(rename.body.notebook.title, 'Thermo II');
  assert.equal(rename.body.notebook.subject, 'Physical Science');
  assert.ok(rename.body.notebook.updatedAt >= physics.updatedAt);
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}`, { method: 'PATCH', json: {} })).status, 400);
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}`, { method: 'PATCH', json: { archived: 'yes' } })).status, 400);

  // Unauthenticated and cross-origin writes are rejected before any owner lookup.
  const anonymous = await fetch(`${url}/api/v1/notebooks/${physics.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ title: 'x' }) });
  assert.equal(anonymous.status, 401);
  const cross = await fetch(`${url}/api/v1/notebooks`, { method: 'POST', headers: { cookie: A.cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x', subject: 'y' }) });
  assert.equal(cross.status, 403);
  assert.equal((await A.call('/api/v1/notebooks', { method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' } })).status, 400);
});

test('one source is shared across two notebooks with distinct instructions and strict owner-and-notebook selection', async () => {
  const A = await session(), B = await session();
  const list = await A.call('/api/v1/notebooks');
  const general = list.body.items.find(item => item.isDefault);
  const physics = (await A.call('/api/v1/notebooks', { json: { title: 'Mechanics', subject: 'Physics' } })).body.notebook;

  const uploaded = await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('momentum.txt', 'Momentum is mass times velocity.\nImpulse changes momentum.\n'.repeat(40))) });
  assert.equal(uploaded.status, 201);
  const source = uploaded.body.source;
  assert.equal(source.state, 'ready');
  assert.equal(source.origin, 'upload');
  assert.equal(source.filename, 'momentum.txt');
  assert.equal(source.hasOriginal, true);
  assert.equal(source.revision, 1);
  assert.equal(source.notebooks.length, 0);
  assert.ok(source.id);

  const stored = wdb.with_workspace_db(db => ({
    segments: db.prepare('select segment, page, text from source_segments where owner = ? and source_id = ?').all(A.owner, source.id),
    chunks: db.prepare('select ordinal, start_char, end_char from source_chunks where owner = ? and source_id = ? order by ordinal').all(A.owner, source.id),
  }));
  assert.equal(stored.segments.length, 1);
  assert.equal(stored.segments[0].page, null);
  assert.equal(stored.chunks.length, 2, '2,360 UTF-16 units split into two bounded chunks');
  assert.equal(stored.chunks[0].start_char, 0);
  assert.equal(stored.chunks.at(-1).end_char, stored.segments[0].text.length);
  assert.equal(stored.chunks[1].start_char, stored.chunks[0].end_char);
  assert.ok(stored.chunks[0].end_char <= sources.CHUNK_MAX_UNITS);

  const linkedDefault = await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'Focus on definitions.' } });
  assert.equal(linkedDefault.status, 200);
  assert.equal(linkedDefault.body.source.instructions, 'Focus on definitions.');
  assert.equal(linkedDefault.body.source.instructionsRev, 1);
  const linkedPhysics = await A.call(`/api/v1/notebooks/${physics.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'Use calculus derivations only.' } });
  assert.equal(linkedPhysics.status, 200);
  assert.equal(linkedPhysics.body.source.instructions, 'Use calculus derivations only.');
  assert.equal(linkedPhysics.body.source.id, source.id);

  const detail = await A.call(`/api/v1/sources/${source.id}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.source.notebooks.map(item => item.id).sort(), [general.id, physics.id].sort());
  assert.deepEqual(detail.body.source.notebooks.map(item => item.instructions), ['Focus on definitions.', 'Use calculus derivations only.']);
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}/sources`)).body.items[0].instructions, 'Use calculus derivations only.');
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}/sources/${source.id}`)).body.source.instructionsRev, 1);

  const edited = await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'Focus on formulas.', instructionsRev: 1 } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.source.instructions, 'Focus on formulas.');
  assert.equal(edited.body.source.instructionsRev, 2);
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}/sources/${source.id}`)).body.source.instructionsRev, 1, 'instructions are per notebook');
  const stale = await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'late edit', instructionsRev: 1 } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'stale_revision');
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: '<script>alert(1)</script>' } })).status, 400);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'x'.repeat(2001) } })).status, 400);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructionsRev: 5 } })).status, 400);
  const unlinkedRev = await A.call(`/api/v1/notebooks/${general.id}/sources/${randomUUID()}`, { method: 'PUT', json: { instructions: 'x', instructionsRev: 1 } });
  assert.equal(unlinkedRev.status, 404);

  // Strict selection: only ready sources linked to the selected notebook resolve, in the caller's order.
  const otherUpload = await A.call('/api/v1/sources', { method: 'POST', body: upload_form({ notebookId: general.id, instructions: 'Keep it brief.' }, txt('energy.txt', 'Energy is conserved.'.repeat(50))) });
  const other = otherUpload.body.source;
  assert.equal(other.notebooks.length, 1);
  assert.equal(other.notebooks[0].instructions, 'Keep it brief.');
  const selected = wdb.with_workspace_db(db => wdb.resolve_scoped_sources(db, A.owner, physics.id, [source.id]));
  assert.equal(selected.length, 1);
  assert.equal(selected[0].instructions, 'Use calculus derivations only.');
  assert.equal(selected[0].instructionsRev, 1);
  const selection = wdb.with_workspace_db(db => {
    try { wdb.resolve_scoped_sources(db, A.owner, physics.id, [other.id]); return 'resolved'; } catch (err) { return err.code; }
  });
  assert.equal(selection, 'not_found', 'a source linked elsewhere is not selectable here');
  assert.equal(wdb.with_workspace_db(db => wdb.resolve_scoped_sources(db, A.owner, physics.id, []).length), 0);
  assert.equal(wdb.with_workspace_db(db => { try { wdb.resolve_scoped_sources(db, B.owner, physics.id, [source.id]); return 'resolved'; } catch (err) { return err.code; } }), 'not_found');
  assert.equal(wdb.with_workspace_db(db => { try { wdb.resolve_scoped_sources(db, A.owner, physics.id, [source.id, source.id]); return 'resolved'; } catch (err) { return err.code; } }), 'bad_request');

  // Cross-owner: B cannot read, list, link, download or select A's source.
  assert.equal((await B.call(`/api/v1/sources/${source.id}`)).status, 404);
  assert.equal((await B.call(`/api/v1/sources/${source.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await B.call(`/api/v1/sources/${source.id}/content`)).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'steal' } })).status, 404);
  const bGeneral = (await B.call('/api/v1/notebooks')).body.items[0];
  assert.equal((await B.call(`/api/v1/notebooks/${bGeneral.id}/sources/${source.id}`, { method: 'PUT', json: {} })).status, 404, 'owner B default notebook cannot link owner A source');
  assert.equal((await B.call(`/api/v1/sources?notebookId=${general.id}`)).status, 404);
  const bSources = await B.call('/api/v1/sources');
  assert.equal(bSources.body.items.length, 0);
  const aSources = await A.call('/api/v1/sources');
  assert.equal(aSources.body.items.length, 2);
  assert.equal((await A.call('/api/v1/sources?q=energy')).body.items.length, 1);
  assert.equal((await A.call('/api/v1/sources?state=pending')).body.items.length, 0);
  assert.deepEqual((await A.call(`/api/v1/sources?notebookId=${physics.id}`)).body.items.map(item => item.id), [source.id]);
  assert.equal((await A.call('/api/v1/sources?state=bogus')).status, 400);

  const content = await A.call(`/api/v1/sources/${source.id}/content`);
  assert.equal(content.status, 200);
  assert.match(content.headers.get('content-type'), /text\/plain/);
  assert.equal(content.headers.get('cache-control'), 'private, no-store');
  assert.equal(content.headers.get('x-content-type-options'), 'nosniff');
  assert.match(content.headers.get('content-disposition'), /^attachment; filename="momentum\.txt"/);
  assert.equal(content.body.toString(), 'Momentum is mass times velocity.\nImpulse changes momentum.\n'.repeat(40));

  assert.equal((await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, { name: 'big.txt', data: new Uint8Array(1048577) }) })).status, 413);
  assert.equal((await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('img.bin', 'x')) })).status, 415);
  assert.equal((await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('empty.txt', '   ')) })).status, 422);
  assert.equal((await A.call('/api/v1/sources', { method: 'POST', body: upload_form({ instructions: '<b>x</b>' }, txt('ok.txt', 'hello world')) })).status, 400);
  assert.equal((await A.call('/api/v1/sources', { method: 'POST', body: upload_form({ notebookId: randomUUID() }, txt('ok.txt', 'hello world')) })).status, 404);
  assert.equal((await A.call('/api/v1/sources', { json: { taskId: 'nope', fileId: randomUUID() } })).status, 404);
  assert.equal((await A.call('/api/v1/sources', { json: { path: '/etc/passwd' } })).status, 400);
  assert.equal((await A.call('/api/v1/sources', { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: '--x--' })).status, 400);
  // A second upload of the same bytes is a new source; originals are never replaced in place.
  const again = await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('momentum.txt', 'Momentum is mass times velocity.')) });
  assert.notEqual(again.body.source.id, source.id);
});

test('planner task files project as pending stubs, promote on first use, and become unavailable when the planner deletes them', async () => {
  const A = await session();
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  const kept = insert_task_file(A.owner, { title: 'Lab report', filename: 'lab-notes.txt', mime: 'text/plain', data: Buffer.from('Titration steps: rinse, fill, titrate, record.') });
  const gone = insert_task_file(A.owner, { title: 'Gone', filename: 'old.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 old') });
  const foreign = insert_task_file('f'.repeat(64), { title: 'Foreign', filename: 'foreign.txt', mime: 'text/plain', data: Buffer.from('not yours') });

  const listed = await A.call('/api/v1/sources');
  assert.equal(listed.status, 200);
  const stubs = listed.body.items.filter(item => item.origin === 'planner');
  assert.equal(stubs.length, 2, 'own task files only');
  assert.ok(stubs.every(item => item.state === 'pending' && !item.hasOriginal && item.bytes === 0));
  const stub = stubs.find(item => item.filename === 'lab-notes.txt');
  assert.equal(stub.originParent, kept.taskId);
  assert.equal(stub.originId, kept.fileId);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${stub.id}`)).status, 200, 'stubs are linked to the default notebook');
  assert.equal((await A.call('/api/v1/sources?state=pending')).body.items.length, 2);
  assert.equal((await A.call('/api/v1/sources?origin=planner&q=lab')).body.items.length, 1);

  const missing = await A.call('/api/v1/sources', { json: { taskId: foreign.taskId, fileId: foreign.fileId } });
  assert.equal(missing.status, 404, 'a foreign task file is not importable');
  const unknown = await A.call('/api/v1/sources', { json: { taskId: kept.taskId, fileId: randomUUID() } });
  assert.equal(unknown.status, 404);

  // Idempotent, single-flight promotion: concurrent imports share one extraction and one source.
  let extractions = 0;
  const counting = async file => { extractions++; await new Promise(resolve => setTimeout(resolve, 20)); return sources.default_source_extractor(file); };
  const [first, second] = await Promise.all([
    sources.import_task_file(A.owner, { taskId: kept.taskId, fileId: kept.fileId }, { extractor: counting }),
    sources.import_task_file(A.owner, { taskId: kept.taskId, fileId: kept.fileId }, { extractor: counting }),
  ]);
  assert.equal(extractions, 1);
  assert.equal(first.id, second.id);
  assert.equal(first.state, 'ready');
  assert.equal(first.hasOriginal, true);
  assert.equal(first.origin, 'planner');
  assert.deepEqual(first.notebooks.map(item => item.id), [general.id]);
  const promoted = await A.call(`/api/v1/sources/${first.id}`);
  assert.equal(promoted.body.source.state, 'ready');
  assert.equal(promoted.body.source.bytes, Buffer.from('Titration steps: rinse, fill, titrate, record.').length);
  const again = await A.call('/api/v1/sources', { json: { taskId: kept.taskId, fileId: kept.fileId } });
  assert.equal(again.status, 201);
  assert.equal(again.body.source.id, first.id, 're-import of a promoted file returns the same source');

  // Deleting the planner file marks only pending stubs unavailable; promoted copies persist as library material.
  const db = planner.planner_db();
  try { db.prepare('delete from task_files where id = ?').run(gone.fileId); } finally { db.close(); }
  const afterDelete = await A.call('/api/v1/sources');
  const goneStub = afterDelete.body.items.find(item => item.originId === gone.fileId);
  assert.equal(goneStub.state, 'unavailable');
  const unavailable = await A.call('/api/v1/sources', { json: { taskId: gone.taskId, fileId: gone.fileId } });
  assert.equal(unavailable.status, 404);
  assert.equal(afterDelete.body.items.find(item => item.id === first.id).state, 'ready');
  assert.equal(wdb.with_workspace_db(db => { try { wdb.resolve_scoped_sources(db, A.owner, general.id, [goneStub.id]); return 'resolved'; } catch (err) { return err.code; } }), 'not_found', 'unavailable sources are not selectable');
  const textBytes = wdb.with_workspace_db(db => db.prepare('select count(*) as n from source_segments where owner = ? and source_id = ?').get(A.owner, goneStub.id).n);
  assert.equal(textBytes, 0);
});

test('unlink is blocked while a chat in the notebook uses the source; delete is owner-wide and keeps a tombstone', async () => {
  const A = await session();
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  const source = (await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('shared.txt', 'Shared library material for unlink tests.')) })).body.source;
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'General guidance' } })).status, 200);
  const chat = insert_chat(A.owner, 'Chat using shared source');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.link_chat_to_notebook_in_tx(tx, A.owner, general.id, chat)));
  attach(A.owner, chat, source.id);

  const blocked = await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'DELETE' });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, 'source_in_use');
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`)).status, 200, 'link is intact after a blocked unlink');

  // Detaching the chat (the chat handler's job) releases the link.
  wdb.with_workspace_db(db => db.prepare('delete from chat_sources where owner = ? and chat_id = ? and source_id = ?').run(A.owner, chat, source.id));
  const unlinked = await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'DELETE' });
  assert.equal(unlinked.status, 200);
  assert.equal(unlinked.body.unlinked, true);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`)).status, 404);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await A.call(`/api/v1/sources/${source.id}`)).status, 200, 'unlinking from one notebook keeps the library source');

  // Owner-wide delete strips links, compat rows and content but keeps identity for provenance.
  const second = (await A.call('/api/v1/notebooks', { json: { title: 'Second', subject: 'Math' } })).body.notebook;
  await A.call(`/api/v1/notebooks/${second.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'math' } });
  const deleted = await A.call(`/api/v1/sources/${source.id}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deleted, true);
  assert.equal(deleted.body.removedNotebooks, 1);
  assert.equal((await A.call(`/api/v1/sources/${source.id}`)).status, 404);
  assert.equal((await A.call(`/api/v1/sources/${source.id}/content`)).status, 404);
  assert.equal((await A.call(`/api/v1/notebooks/${second.id}/sources`)).body.items.length, 0);
  const again = await A.call(`/api/v1/sources/${source.id}`, { method: 'DELETE' });
  assert.equal(again.status, 200);
  assert.equal(again.body.deleted, false, 'deleting a tombstone is idempotent');
  const tombstone = wdb.with_workspace_db(db => db.prepare("select state, original, bytes, revision from library_sources where owner = ? and id = ?").get(A.owner, source.id));
  assert.equal(tombstone.state, 'deleted');
  assert.equal(tombstone.original, null);
  assert.equal(tombstone.bytes, 0);
  assert.equal(tombstone.revision, 2);
  assert.equal(wdb.with_workspace_db(db => db.prepare('select count(*) as n from source_segments where owner = ? and source_id = ?').get(A.owner, source.id).n), 0);
  assert.equal((await A.call('/api/v1/sources')).body.items.some(item => item.id === source.id), false);

  // A deleted planner task file cannot be re-promoted under the same identity.
  const task = insert_task_file(A.owner, { title: 'Once', filename: 'once.txt', mime: 'text/plain', data: Buffer.from('once only') });
  const promoted = (await A.call('/api/v1/sources', { json: { taskId: task.taskId, fileId: task.fileId } })).body.source;
  assert.equal(promoted.state, 'ready');
  assert.equal((await A.call(`/api/v1/sources/${promoted.id}`, { method: 'DELETE' })).status, 200);
  const repeat = await A.call('/api/v1/sources', { json: { taskId: task.taskId, fileId: task.fileId } });
  assert.equal(repeat.status, 409);
});

test('legacy chat documents become reusable sources with the same ID and are stripped on source delete', async () => {
  const A = await session();
  const legacyChat = randomUUID(), legacyDoc = randomUUID();
  wdb.with_workspace_db(db => {
    db.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)').run(legacyChat, A.owner, 'Old upload chat', 1000);
    db.prepare('insert into documents (chat, filename, content, id) values (?, ?, ?, ?)').run(legacyChat, 'old-notes.txt', 'Legacy flattened text about mitochondria.', legacyDoc);
    db.prepare('insert into embeddings (document, fingerprint, chunk, vector) values (?, ?, ?, ?)').run(legacyDoc, 'fp', 0, new Uint8Array([1, 2]));
  });
  const listed = await A.call('/api/v1/sources');
  const legacy = listed.body.items.find(item => item.id === legacyDoc);
  assert.ok(legacy, 'legacy document is projected with the same ID');
  assert.equal(legacy.origin, 'legacy-chat');
  assert.equal(legacy.state, 'ready');
  assert.equal(legacy.hasOriginal, false);
  assert.equal(legacy.filename, 'old-notes.txt');
  const detail = await A.call(`/api/v1/sources/${legacyDoc}`);
  assert.equal(detail.body.source.chats, 1);
  assert.equal(detail.body.source.notebooks.length, 1);
  const chatRow = wdb.with_workspace_db(db => wdb.get_owned_chat(db, A.owner, legacyChat));
  assert.equal(chatRow.notebookId, detail.body.source.notebooks[0].id);
  assert.equal(wdb.with_workspace_db(db => wdb.resolve_scoped_sources(db, A.owner, chatRow.notebookId, [legacyDoc]).length), 1);
  assert.equal((await A.call('/api/v1/sources')).body.items.filter(item => item.id === legacyDoc).length, 1, 'projection is idempotent');

  assert.equal((await A.call(`/api/v1/sources/${legacyDoc}`, { method: 'DELETE' })).status, 200);
  const compat = wdb.with_workspace_db(db => ({
    documents: db.prepare('select count(*) as n from documents where id = ?').get(legacyDoc).n,
    embeddings: db.prepare('select count(*) as n from embeddings where document = ?').get(legacyDoc).n,
    chat: db.prepare('select count(*) as n from chats where id = ?').get(legacyChat).n,
  }));
  assert.deepEqual(compat, { documents: 0, embeddings: 0, chat: 1 }, 'the chat itself survives');
});

test('a chat moves only into an owned active notebook that links every active chat source', async () => {
  const A = await session(), B = await session();
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  const math = (await A.call('/api/v1/notebooks', { json: { title: 'Calculus', subject: 'Math' } })).body.notebook;
  const source = (await A.call('/api/v1/sources', { method: 'POST', body: upload_form({ notebookId: general.id }, txt('calc.txt', 'Derivatives measure change.'.repeat(30))) })).body.source;
  const chat = insert_chat(A.owner, 'Calculus chat');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.link_chat_to_notebook_in_tx(tx, A.owner, general.id, chat)));
  attach(A.owner, chat, source.id);
  const plain = insert_chat(A.owner, 'Plain chat');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.link_chat_to_notebook_in_tx(tx, A.owner, general.id, plain)));

  const chats = await A.call(`/api/v1/notebooks/${general.id}/chats`);
  assert.equal(chats.status, 200);
  assert.equal(chats.body.notebook.id, general.id);
  assert.equal(chats.body.items.length, 2);
  assert.deepEqual(chats.body.items.find(item => item.id === chat).sourceIds, [source.id]);
  assert.deepEqual(chats.body.items.find(item => item.id === plain).sourceIds, []);
  assert.ok(chats.body.items[0].at >= chats.body.items[1].at);

  const rejected = await A.call(`/api/v1/notebooks/${math.id}/chats/${chat}`, { method: 'PATCH', body: '{}' });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.code, 'conflict');
  assert.equal(wdb.with_workspace_db(db => wdb.get_owned_chat(db, A.owner, chat)).notebookId, general.id);

  await A.call(`/api/v1/notebooks/${math.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'rigorous' } });
  const moved = await A.call(`/api/v1/notebooks/${math.id}/chats/${chat}`, { method: 'PATCH', body: '{}' });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.moved, true);
  assert.equal(moved.body.notebookId, math.id);
  assert.equal(wdb.with_workspace_db(db => wdb.get_owned_chat(db, A.owner, chat)).notebookId, math.id);
  const same = await A.call(`/api/v1/notebooks/${math.id}/chats/${chat}`, { method: 'PATCH' });
  assert.equal(same.status, 200);
  assert.equal(same.body.moved, false);
  const plainMove = await A.call(`/api/v1/notebooks/${math.id}/chats/${plain}`, { method: 'PATCH' });
  assert.equal(plainMove.status, 200);
  assert.equal((await A.call(`/api/v1/notebooks/${math.id}/chats`)).body.items.length, 2);
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}`)).body.chats, 0);
  const one = await A.call(`/api/v1/notebooks/${math.id}/chats?limit=1`);
  assert.equal(one.body.items.length, 1);
  const two = await A.call(`/api/v1/notebooks/${math.id}/chats?limit=1&cursor=${encodeURIComponent(one.body.nextCursor)}`);
  assert.equal(two.body.items.length, 1);
  assert.notEqual(two.body.items[0].id, one.body.items[0].id);

  assert.equal((await B.call(`/api/v1/notebooks/${general.id}/chats/${chat}`, { method: 'PATCH' })).status, 404);
  const bGeneral = (await B.call('/api/v1/notebooks')).body.items[0];
  assert.equal((await B.call(`/api/v1/notebooks/${bGeneral.id}/chats/${chat}`, { method: 'PATCH' })).status, 404);
  assert.equal((await A.call(`/api/v1/notebooks/${randomUUID()}/chats/${chat}`, { method: 'PATCH' })).status, 404);
  assert.equal((await A.call(`/api/v1/notebooks/${math.id}/chats/${randomUUID()}`, { method: 'PATCH' })).status, 404);
  assert.equal((await A.call(`/api/v1/notebooks/${math.id}/chats/not-a-chat`, { method: 'PATCH' })).status, 404);
});

test('archived notebooks are read-only until restored and the default notebook cannot be archived', async () => {
  const A = await session();
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  const history = (await A.call('/api/v1/notebooks', { json: { title: 'Rome', subject: 'History' } })).body.notebook;
  const source = (await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt('rome.txt', 'The republic became an empire.'.repeat(20))) })).body.source;
  await A.call(`/api/v1/notebooks/${history.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'primary sources' } });
  const chat = insert_chat(A.owner, 'Roman chat');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.link_chat_to_notebook_in_tx(tx, A.owner, history.id, chat)));
  attach(A.owner, chat, source.id);

  const locked = await A.call(`/api/v1/notebooks/${general.id}`, { method: 'PATCH', json: { archived: true } });
  assert.equal(locked.status, 409);
  assert.equal(locked.body.code, 'default_notebook_locked');
  assert.equal((await A.call(`/api/v1/notebooks/${general.id}`)).body.notebook.archivedAt, null);

  const archived = await A.call(`/api/v1/notebooks/${history.id}`, { method: 'PATCH', json: { archived: true } });
  assert.equal(archived.status, 200);
  assert.ok(archived.body.notebook.archivedAt >= archived.body.notebook.updatedAt - 5);
  assert.equal((await A.call('/api/v1/notebooks')).body.items.some(item => item.id === history.id), false);
  assert.equal((await A.call('/api/v1/notebooks?includeArchived=true')).body.items.some(item => item.id === history.id), true);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}`)).status, 200, 'archived notebooks stay readable');
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/chats`)).status, 200);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/sources`)).status, 200);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/progress`)).status, 200);

  const readonly = await A.call(`/api/v1/notebooks/${history.id}`, { method: 'PATCH', json: { title: 'Renamed' } });
  assert.equal(readonly.status, 409);
  assert.equal(readonly.body.code, 'notebook_archived');
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/sources/${source.id}`, { method: 'PUT', json: { instructions: 'edit' } })).status, 409);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/sources/${source.id}`, { method: 'DELETE' })).status, 409);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}/chats/${randomUUID()}`, { method: 'PATCH' })).status, 409);
  const other = (await A.call('/api/v1/notebooks', { json: { title: 'Other', subject: 'History' } })).body.notebook;
  assert.equal((await A.call(`/api/v1/notebooks/${other.id}/chats/${chat}`, { method: 'PATCH' })).status, 409, 'sources linked only to the archived notebook block the move');
  assert.equal(wdb.with_workspace_db(db => wdb.get_owned_chat(db, A.owner, chat)).notebookId, history.id);
  assert.equal(await code_of(() => learning.record_event(A.cookie.slice('fubelt.ss='.length), { kind: 'quiz', topic: 'Rome', score: 3, total: 4 }, { notebookId: history.id })), 'notebook_archived');

  const restored = await A.call(`/api/v1/notebooks/${history.id}`, { method: 'PATCH', json: { archived: false } });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.notebook.archivedAt, null);
  assert.equal((await A.call('/api/v1/notebooks')).body.items.some(item => item.id === history.id), true);
  assert.equal((await A.call(`/api/v1/notebooks/${history.id}`, { method: 'PATCH', json: { archived: false } })).status, 200);
  const rename = await A.call(`/api/v1/notebooks/${history.id}`, { method: 'PATCH', json: { title: 'Roman Republic' } });
  assert.equal(rename.status, 200);
  assert.equal(rename.body.notebook.title, 'Roman Republic');
});

test('a source-in-use race between unlink and attach always ends in a consistent state', async () => {
  const A = await session();
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  for (let round = 0; round < 8; round++) {
    const source = (await A.call('/api/v1/sources', { method: 'POST', body: upload_form({}, txt(`race-${round}.txt`, `Race material ${round}.\n`.repeat(60))) })).body.source;
    assert.equal((await A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'PUT', json: {} })).status, 200);
    const chat = insert_chat(A.owner, `Race chat ${round}`);
    wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => wdb.link_chat_to_notebook_in_tx(tx, A.owner, general.id, chat)));
    // Odd rounds delay the attaches so the unlink can win first; even rounds let them race head-on.
    const delay = round % 2 === 1 ? 15 : 0;
    const lateAttach = () => new Promise(resolve => setTimeout(resolve, delay)).then(() => attach(A.owner, chat, source.id)).then(() => 'attached', err => err.code);
    const results = await Promise.all([
      A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'DELETE' }),
      lateAttach(),
      lateAttach(),
      A.call(`/api/v1/notebooks/${general.id}/sources/${source.id}`, { method: 'DELETE' }),
    ]);
    const unlinkStatuses = [results[0].status, results[3].status];
    const linked = wdb.with_workspace_db(db => Boolean(wdb.get_owned_notebook_source(db, A.owner, general.id, source.id)));
    const attachments = wdb.with_workspace_db(db => db.prepare('select count(*) as n from chat_sources where owner = ? and chat_id = ? and source_id = ?').get(A.owner, chat, source.id).n);
    if (linked) {
      assert.equal(attachments, 1, 'an attach that lands keeps the link alive');
      assert.ok(unlinkStatuses.every(status => status === 409), `unlink must be blocked once a chat uses the source (${unlinkStatuses})`);
      assert.ok(results.slice(1, 3).every(result => result === 'attached'));
    } else {
      assert.equal(attachments, 0, 'an attach after unlink is rejected');
      assert.ok(unlinkStatuses.some(status => status === 200), `one unlink wins (${unlinkStatuses})`);
      assert.ok(results.slice(1, 3).every(result => result === 'not_found'), JSON.stringify(results.slice(1, 3)));
    }
  }
});

test('progress groups learning events per notebook, isolates owners, and clears with learning history', async () => {
  const A = await session(), B = await session();
  const tokenA = A.cookie.slice('fubelt.ss='.length), tokenB = B.cookie.slice('fubelt.ss='.length);
  const general = (await A.call('/api/v1/notebooks')).body.items.find(item => item.isDefault);
  const physics = (await A.call('/api/v1/notebooks', { json: { title: 'Waves', subject: 'Physics' } })).body.notebook;
  const bGeneral = (await B.call('/api/v1/notebooks')).body.items[0];
  const bPhysics = (await B.call('/api/v1/notebooks', { json: { title: 'B Waves', subject: 'Physics' } })).body.notebook;

  await learning.record_event(tokenA, { kind: 'quiz', topic: 'Waves', score: 4, total: 5 });
  await learning.record_event(tokenA, { kind: 'quiz', topic: 'Waves', score: 5, total: 5 }, { notebookId: physics.id });
  await learning.record_event(tokenA, { kind: 'flashcard', topic: 'Interference', score: 1, total: 2 }, { notebookId: physics.id });
  await learning.record_event(tokenA, { kind: 'notes', topic: 'Waves', detail: 'study notes' }, { notebookId: physics.id, eventId: randomUUID() });
  assert.equal(await code_of(() => learning.record_event(tokenA, { kind: 'exam', topic: 'Waves', score: 9, total: 10 }, { notebookId: bPhysics.id })), 'not_found');
  assert.equal(await code_of(() => learning.record_event(tokenA, { kind: 'exam', topic: 'Waves', score: 9, total: 10 }, { notebookId: 'nope' })), 'not_found');
  await learning.record_event(tokenB, { kind: 'exam', topic: 'Waves', score: 10, total: 10 }, { notebookId: bPhysics.id });

  const physicsProgress = await A.call(`/api/v1/notebooks/${physics.id}/progress`);
  assert.equal(physicsProgress.status, 200);
  const scoped = physicsProgress.body;
  assert.equal(scoped.notebook.id, physics.id);
  assert.equal(scoped.events, 3);
  assert.deepEqual(scoped.byKind, { quiz: 1, flashcard: 1, notes: 1 });
  assert.deepEqual(scoped.scored, { correct: 6, total: 7, accuracy: 6 / 7, attempts: 2 });
  assert.equal(scoped.mastery.length, 2);
  assert.equal(scoped.activity.today, 8, 'points come from the notebook events only');
  assert.equal(scoped.chats, 0);
  assert.equal(scoped.sources, 0);

  const generalProgress = await A.call(`/api/v1/notebooks/${general.id}/progress`);
  assert.equal(generalProgress.body.events, 1, 'the default notebook inherits unmapped history');
  assert.equal(generalProgress.body.byKind.quiz, 1);
  assert.equal(generalProgress.body.scored.correct, 4);

  assert.equal((await B.call(`/api/v1/notebooks/${physics.id}/progress`)).status, 404);
  assert.equal((await B.call(`/api/v1/notebooks/${general.id}/progress`)).status, 404);
  const bProgress = await B.call(`/api/v1/notebooks/${bPhysics.id}/progress`);
  assert.equal(bProgress.body.events, 1);
  assert.equal(bProgress.body.scored.correct, 10);
  assert.equal((await B.call(`/api/v1/notebooks/${bGeneral.id}/progress`)).body.events, 0);

  // A retry with the same committed action ID does not record a second event.
  const actionId = randomUUID();
  await learning.record_event(tokenA, { kind: 'quiz', topic: 'Waves', score: 1, total: 1 }, { notebookId: physics.id, eventId: actionId });
  await learning.record_event(tokenA, { kind: 'quiz', topic: 'Waves', score: 1, total: 1 }, { notebookId: physics.id, eventId: actionId });
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}/progress`)).body.events, 4);
  assert.equal((await A.call(`/api/v1/notebooks/${physics.id}`)).body.chats, 0);

  await learning.clear_learning(tokenA);
  const cleared = await A.call(`/api/v1/notebooks/${physics.id}/progress`);
  assert.equal(cleared.body.events, 0);
  assert.equal(cleared.body.scored.attempts, 0);
  assert.equal(cleared.body.activity.goal, 20);
  assert.equal((await B.call(`/api/v1/notebooks/${bPhysics.id}/progress`)).body.events, 1, 'clearing one owner leaves others untouched');
  assert.equal(wdb.with_workspace_db(db => db.prepare('select count(*) as n from notebook_progress where owner = ?').get(A.owner).n), 0);

  const service = progress.get_notebook_progress(A.owner, physics.id);
  assert.equal(service.notebook.id, physics.id);
  assert.deepEqual(service.recent, []);
});

test('the services validate inputs and chunking never splits surrogate pairs', () => {
  const text = `${'a'.repeat(1999)}😀${'b'.repeat(3000)}`;
  const spans = sources.chunk_text(text);
  assert.ok(spans.length >= 2);
  for (const span of spans) assert.ok(span.end - span.start <= sources.CHUNK_MAX_UNITS);
  assert.equal(spans[0].start, 0);
  assert.equal(spans.at(-1).end, text.length);
  for (let i = 1; i < spans.length; i++) assert.equal(spans[i].start, spans[i - 1].end);
  for (const span of spans) {
    const last = text.charCodeAt(span.end - 1);
    assert.ok(!(last >= 0xd800 && last <= 0xdbff), 'no high surrogate at a chunk end');
  }
  assert.deepEqual(sources.chunk_text('   '), []);
  assert.equal(sources.sanitize_filename('..\\..\\evil\u0001.txt'), 'evil.txt');
  assert.equal(sources.sanitize_filename('a/b/c.pdf'), 'c.pdf');
  assert.equal(sources.sanitize_mime('TEXT/PLAIN; charset=utf-8'), 'text/plain');
  assert.equal(sources.sanitize_mime('<script>'), null);
  assert.equal(sources.sanitize_mime('text/plain\r\nSet-Cookie: x'), null);
  assert.throws(() => sources.normalize_extracted({ text: 'x', segments: [{ segment: 1, page: 5, label: null, text: 'x' }], pageCount: 2 }), err => err.status === 422);
  assert.throws(() => sources.normalize_extracted({ text: ' ', segments: [{ segment: 1, page: null, label: null, text: ' ' }], pageCount: null }), err => err.status === 422);
  assert.throws(() => sources.normalize_extracted({ text: 'x'.repeat(200001), segments: [{ segment: 1, page: null, label: null, text: 'x'.repeat(200001) }], pageCount: null }), err => err.code === 'payload_too_large');
});
