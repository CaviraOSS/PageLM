import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyChatEvent } from '../src/app/(workspace)/workspace/chat/chat-protocol.ts';
import { ensure_workspace_schema } from '../dist/modules/db/workspace-schema.js';

const chart = {
  version: 1,
  categoryLabel: 'Period',
  valueLabel: 'Change (%)',
  points: [{ label: 'April', value: -4 }, { label: 'May', value: 0 }, { label: 'June', value: 12 }],
};
const table = {
  version: 1,
  columns: ['Period', 'Description'],
  rows: [['April', 'Decline'], ['May', 'No change']],
};

test('chart and table data accept only bounded, versioned, rectangular or numeric data', async () => {
  const { chat_artifact_schemas } = await import('../dist/modules/workspace/chat-artifacts.js');
  const valid = (kind, data) => chat_artifact_schemas[kind].safeParse(data).success;
  assert.ok(valid('chart', chart));
  assert.ok(valid('table', table));
  for (const value of [
    { ...chart, version: 2 }, { ...chart, src: 'https://example.invalid/' },
    { ...chart, points: [{ label: 'April', value: Infinity }] },
    { ...chart, points: [{ label: 'April', value: '12' }] },
    { ...chart, points: [{ label: '<svg onload="x">', value: 12 }] },
    { ...chart, points: Array(100).fill(chart.points[0]) },
  ]) assert.equal(valid('chart', value), false);
  for (const value of [
    { ...table, rows: [['April']] },
    { ...table, rows: [[{ html: '<b>April</b>' }, 'Decline']] },
    { ...table, rows: [['April', 'a'.repeat(1000)]] },
    { ...table, rows: [['April', '<script>foo</script>']] },
    { ...table, rows: Array(100).fill(table.rows[0]) },
    { ...table, sourceId: randomUUID() },
  ]) assert.equal(valid('table', value), false);
});

test('optional artifact validation does not discard safe text or trust model source pointers', async () => {
  const { resolve_chat_artifact_reply } = await import('../dist/modules/ai/chat-artifact.js');
  const reply = {
    title: 'Reading the trend',
    explanation: 'Synthetic results fluctuate. <script>not executable</script>',
    citationIds: ['E999'],
    sections: [{ blocks: [{ type: 'html', html: '<script>bad()</script>' }] }],
    sources: [{ url: 'https://example.invalid/' }],
    artifact: { title: 'Monthly change', data: chart, citationIds: ['E999'] },
  };
  const accepted = resolve_chat_artifact_reply(JSON.stringify(reply), 'chart');
  assert.equal(accepted.answer.introduction, reply.explanation);
  assert.deepEqual(accepted.answer.sections, []);
  assert.equal(accepted.answer.sources, undefined);
  assert.deepEqual(accepted.artifact?.content, chart);
  assert.deepEqual(accepted.citations, []);
  assert.deepEqual(accepted.artifact?.citations, []);
  const textOnly = resolve_chat_artifact_reply(JSON.stringify({ title: reply.title, explanation: reply.explanation }), 'chart');
  assert.deepEqual(textOnly, { ...accepted, artifact: null });

  for (const artifact of [
    null,
    undefined,
    { ...reply.artifact, sourceId: randomUUID() },
    { ...reply.artifact, title: '<svg></svg>' },
    { ...reply.artifact, data: table },
    { ...reply.artifact, data: { ...chart, points: Array(100).fill(chart.points[0]) } },
  ]) {
    const rejected = resolve_chat_artifact_reply(JSON.stringify({ ...reply, artifact }), 'chart');
    assert.deepEqual(rejected.answer, accepted.answer);
    assert.equal(rejected.artifact, null);
  }
});

test('a terminal event matches history by sequence and carries only the artifact reference', () => {
  const prior = { seq: 2, role: 'assistant', content: 'Same answer' };
  const id = randomUUID();
  const state = {
    messages: [prior, { seq: 3, role: 'user', content: 'Again' }],
    partial: 'draft response', phase: '', error: '', received: false, pending: true,
  };
  const event = { type: 'answer', seq: 4, answer: prior.content, artifact: { kind: 'chart', id, url: 'https://example.invalid' } };
  const next = applyChatEvent(state, event);
  assert.deepEqual(next.messages.at(-1), { ...prior, seq: 4, artifact: { kind: 'chart', id } });
  assert.equal(next.partial, '');
  assert.deepEqual(applyChatEvent({ ...next, received: false }, event).messages, next.messages);
});

test('the v2 upgrade rolls back cleanly and preserves artifacts, sources, cards and chat history', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  try {
    const stop = (version, phase) => {
      if (version === 3 && phase === 'before_record') throw new Error('migration stopped');
    };
    assert.throws(() => ensure_workspace_schema(db, { onMigrationStep: stop }), /migration stopped/);
    const owner = 'fixture-owner', notebookId = randomUUID(), artifactId = randomUUID(), sourceId = randomUUID();
    db.prepare('INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated) VALUES (?, ?, ?, ?, 1, 1, 1)').run(notebookId, owner, 'Fixture', '');
    db.prepare(`INSERT INTO artifacts (id, owner, notebook_id, kind, payload_id, title, description, legacy, config_json, payload_json, citations_json, revision, created, updated, deleted)
      VALUES (?, ?, ?, 'flashcards', ?, 'Existing artifact', '', 0, '{"version":1,"settings":{}}', '{"cards":[]}', '[]', 4, 1, 2, 3)`)
      .run(artifactId, owner, notebookId, randomUUID());
    db.prepare(`INSERT INTO library_sources (id, owner, filename, origin, state, bytes, revision, created, updated)
      VALUES (?, ?, 'fixture.txt', 'upload', 'ready', 0, 1, 1, 1)`).run(sourceId, owner);
    db.prepare('INSERT INTO artifact_sources VALUES (?, ?, ?, 0, ?, 1, 1)').run(owner, artifactId, sourceId, 'fixture.txt');
    db.prepare('INSERT INTO artifact_cards VALUES (?, ?, ?)').run(owner, artifactId, 'fixture-card');
    const chatId = randomUUID();
    db.prepare('INSERT INTO chats VALUES (?, ?, ?, 1)').run(chatId, owner, 'Fixture chat');
    db.prepare("INSERT INTO messages (chat, role, content, at) VALUES (?, 'assistant', 'Legacy reply', 1)").run(chatId);
    const snapshot = () => ['artifacts', 'artifact_sources', 'artifact_cards'].map(table => db.prepare(`SELECT * FROM ${table}`).all());
    const old = snapshot();
    assert.throws(() => ensure_workspace_schema(db, { onMigrationStep: stop }), /migration stopped/);
    assert.deepEqual(snapshot(), old);
    assert.deepEqual(ensure_workspace_schema(db).applied, [3]);
    assert.deepEqual(snapshot(), old);
    const message = db.prepare('SELECT content, artifact_kind, artifact_id FROM messages').get();
    assert.deepEqual({ ...message }, { content: 'Legacy reply', artifact_kind: null, artifact_id: null });
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});
