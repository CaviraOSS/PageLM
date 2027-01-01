import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import WebSocket from 'ws';
import { chartData, tableData, startChatArtifactApp } from './fixtures/chat-artifact-app.mjs';

test('Chat data artifacts share notebook evidence and edits across live answers, replay and history', { timeout: 30000 }, async () => {
  const { origin, prompts, shutdown } = await startChatArtifactApp();
  const session = async () => (await fetch(origin + '/chats')).headers.get('set-cookie').split(';')[0];
  const stream = async (path, cookie) => {
    const ws = new WebSocket(origin.replace('http', 'ws') + path, { headers: { origin, cookie } });
    const events = [];
    ws.on('message', data => events.push(JSON.parse(String(data))));
    await once(ws, 'close');
    return events;
  };
  const call = (path, cookie, method = 'GET', data, revision) => fetch(origin + path, {
    method,
    headers: { cookie, ...(data && !(data instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...(revision ? { 'if-match': String(revision) } : {}) },
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  const start = async (cookie, data) => {
    const response = await call('/chat', cookie, 'POST', data);
    assert.equal(response.status, 202);
    const job = await response.json();
    const events = await stream(job.stream, cookie);
    const answer = events.find(event => event.type === 'answer');
    assert.ok(answer, JSON.stringify(events));
    return { job, events, answer };
  };
  try {
    const owner = await session(), other = await session();
    assert.notEqual(owner, other);
    const notebookResponse = await call('/api/v1/notebooks', owner, 'POST', { title: 'Synthetic activity', subject: 'Statistics' });
    assert.equal(notebookResponse.status, 201);
    const { notebook } = await notebookResponse.json();
    const form = new FormData();
    form.set('q', 'Plot the change by month for this synthetic series');
    form.set('mode', 'Explain');
    form.set('length', 'Short');
    form.set('memory', 'false');
    form.set('web', 'false');
    form.set('artifactKind', 'chart');
    form.set('notebookId', notebook.id);
    form.set('file', new Blob(['Synthetic change by month: April -4%, May 0%, June +12%, and July +8%.'], { type: 'text/plain' }), 'monthly-activity.txt');
    const chart = await start(owner, form);
    assert.equal(chart.job.notebookId, notebook.id);
    const chartId = chart.answer.artifact.id;
    assert.deepEqual(chart.answer.artifact, { kind: 'chart', id: chartId });
    assert.deepEqual(chart.answer.structured.sections, []);
    assert.equal(chart.answer.structured.sources, undefined);
    assert.equal(chart.answer.citations.length, 1);
    assert.equal(chart.answer.citations[0].sourceId, chart.job.documents[0].id);
    assert.equal(chart.events.some(event => event.type === 'token'), false);
    assert.equal(prompts[0].stream, false);
    assert.match(prompts[0].system, /Explain the reasoning/);
    assert.match(prompts[0].user, /April -4%/);

    const artifactPath = `/api/v1/artifacts/${chartId}`;
    const detail = async () => (await (await call(artifactPath, owner)).json()).artifact;
    const saved = await detail();
    assert.equal(saved.notebookId, chart.job.notebookId);
    assert.deepEqual(saved.payload, chartData);
    assert.equal(saved.citations.length, 1);
    assert.equal(saved.citations[0].sourceId, chart.job.documents[0].id);
    assert.equal(saved.sources[0].id, chart.job.documents[0].id);
    assert.equal((await call(`/chats/${chart.job.chatId}`, other)).status, 404);
    assert.equal((await call(artifactPath, other)).status, 404);
    assert.equal((await call(artifactPath, other, 'PATCH', { title: 'Not mine' }, saved.revision)).status, 404);
    await assert.rejects(stream(chart.job.stream, other), { code: 'ECONNRESET' });

    const patch = (data, revision = saved.revision) => call(artifactPath, owner, 'PATCH', data, revision);
    assert.equal((await patch({ content: { ...chartData, points: Array(80).fill(chartData.points[0]) } })).status, 400);
    assert.equal((await patch({ content: { ...chartData, sourceId: chart.job.documents[0].id } })).status, 400);
    assert.equal((await detail()).revision, saved.revision);
    const edited = { ...chartData, points: chartData.points.map((point, i) => i === 0 ? { ...point, value: -6 } : point) };
    const update = await patch({ content: edited });
    assert.equal(update.status, 200);
    assert.deepEqual((await update.json()).artifact.citations, []);
    const conflict = await patch({ title: 'Stale' });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).code, 'stale_revision');
    assert.deepEqual((await detail()).payload, edited);

    const historyPath = `/chats/${chart.job.chatId}`;
    const replay = (await stream(chart.job.stream, owner)).find(event => event.type === 'answer');
    assert.deepEqual(replay.artifact, chart.answer.artifact);
    const history = async () => (await (await call(historyPath, owner)).json()).messages;
    const reloaded = (await history()).at(-1);
    assert.equal(reloaded.seq, replay.seq);
    assert.deepEqual(reloaded.artifact, replay.artifact);
    assert.equal(reloaded.citations.length, 1);

    const next = (q, artifactKind) => start(owner, { chatId: chart.job.chatId, q, artifactKind, memory: false, web: false });
    const table = await next('Summarize the same figures', 'table');
    const tablePath = `/api/v1/artifacts/${table.answer.artifact.id}`;
    const savedTable = (await (await call(tablePath, owner)).json()).artifact;
    assert.deepEqual(savedTable.payload, tableData);
    const tableEdit = { ...tableData, rows: [['May', '0%', 'Edited note']] };
    assert.equal((await call(tablePath, owner, 'PATCH', { content: tableEdit }, savedTable.revision)).status, 200);
    assert.deepEqual((await (await call(tablePath, owner)).json()).artifact.payload, tableEdit);

    for (const [q, kind] of [['malformed fixture', 'chart'], ['oversized fixture', 'table']]) {
      const result = await next(q, kind);
      assert.deepEqual(result.answer.artifact, { kind });
      assert.match(result.answer.structured.introduction, /largest gain/);
      assert.deepEqual((await history()).at(-1).artifact, { kind });
    }
    const lesson = await next('Hello');
    assert.ok(lesson.events.some(event => event.type === 'token'));
    assert.equal(lesson.answer.artifact, undefined);
    assert.equal((await history()).at(-1).artifact, undefined);

    const list = `/api/v1/artifacts?notebookId=${chart.job.notebookId}`;
    const items = (await (await call(list, owner)).json()).items;
    assert.deepEqual(new Set(items.map(item => item.id)), new Set([chartId, savedTable.id]));
    assert.equal((await call(list, other)).status, 404);
    const notebookPath = `/api/v1/notebooks/${notebook.id}`;
    assert.equal((await call(notebookPath, owner, 'PATCH', { archived: true })).status, 200);
    assert.equal((await detail()).notebookArchived, true);
    const archived = await patch({ title: 'Read only' }, saved.revision + 1);
    assert.equal(archived.status, 409);
    assert.equal((await archived.json()).code, 'notebook_archived');
    assert.equal((await call(notebookPath, owner, 'PATCH', { archived: false })).status, 200);
    assert.equal((await call(tablePath, owner, 'DELETE', undefined, savedTable.revision + 1)).status, 200);
    assert.equal((await call(tablePath, owner)).status, 404);
    assert.deepEqual((await history()).find(message => message.seq === table.answer.seq).artifact, { kind: 'table' });
    assert.equal((await call(historyPath, owner, 'DELETE')).status, 200);
    assert.equal((await call(artifactPath, owner)).status, 200, 'saved artifacts outlive the chat');
  } finally { await shutdown(); }
});
