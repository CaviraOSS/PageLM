import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-workspace-artifacts-'));
const dist = name => new URL(`../dist/modules/${name}.js`, import.meta.url).href;
const load = name => import(dist(name));

let sqlite, wdb, artifacts, session_store, smartnotes, podcast, flashcards, report, video;
let token, other_token, owner, other;

before(async () => {
  process.chdir(dir);
  sqlite = await load('db/sqlite');
  wdb = await load('workspace/db');
  artifacts = await load('workspace/artifacts');
  session_store = (await load('auth/sessions')).session_store;
  smartnotes = await load('study/smartnotes');
  podcast = await load('audio/podcast');
  flashcards = await load('study/flashcards');
  report = await load('study/report');
  video = await load('study/video');
  const store = session_store();
  token = store.create();
  other_token = store.create();
  owner = sqlite.owner_key(token);
  other = sqlite.owner_key(other_token);
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const storage_db = (file, readOnly = true) => new DatabaseSync(join(dir, 'storage', file), { readOnly });
const count_rows = (file, table) => {
  const db = storage_db(file);
  try { return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n); } finally { db.close(); }
};
const catalog_count = (ownerId, kind) => wdb.with_workspace_db(db => Number(db.prepare('SELECT COUNT(*) AS n FROM artifacts WHERE owner = ? AND kind = ? AND deleted IS NULL').get(ownerId, kind).n));
const make_notebook = (ownerId, archived = null) => wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => {
  const id = randomUUID();
  tx.prepare(`INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, 'Biology', 'Biology', 0, 1, 1, ?)`).run(id, ownerId, archived);
  return id;
}));
const make_source = (ownerId, { notebookId, filename = 'physics.pdf', state = 'ready' } = {}) => {
  const sourceId = randomUUID(), now = Date.now();
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => {
    tx.prepare(`INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, page_count, revision, created, updated)
      VALUES (?, ?, ?, 'application/pdf', 'upload', ?, ?, ?, 2, 1, ?, ?)`).run(sourceId, ownerId, filename, state, state === 'deleted' ? null : new Uint8Array([1, 2, 3]), state === 'deleted' ? 0 : 3, now, now);
    const notebook = wdb.ensure_default_notebook_in_tx(tx, ownerId, now);
    tx.prepare(`INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated) VALUES (?, ?, ?, '', 1, ?, ?)
      ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`).run(ownerId, notebookId ?? notebook.id, sourceId, now, now);
  }));
  return sourceId;
};
const write_note = (ownerId, id, bytes = 4) => ({ tx, schema }) => sqlite.save_file_in_tx(tx, 'notes', ownerId, id, new Uint8Array(bytes), { schema });
const write_podcast = (ownerId, id, title = 'Podcast') => ({ tx, schema }) => {
  sqlite.save_file_in_tx(tx, 'podcasts', ownerId, id, new Uint8Array(4), { schema });
  tx.prepare(`INSERT INTO ${schema}.podcast_meta (id, owner, topic, title, summary, style, format_length, script, created) VALUES (?, ?, 'Topic', ?, 'Summary', 'explainer', 'standard', '{"segments":[],"starts":[1]}', 1)`).run(id, ownerId, title);
};
const quiz_content = () => ({ items: [1, 2, 3, 4, 5].map(id => ({ id, question: `Question ${id}?`, options: ['Alpha', 'Beta', 'Gamma', 'Delta'], correct: 1, hint: 'Hint', explanation: 'Explanation' })) });
const map_content = () => ({ topic: 'Photosynthesis', summary: 'Light into chemical energy.', branches: [{ title: 'Light reactions', description: 'In the thylakoid.' }, { title: 'Calvin cycle', description: 'In the stroma.' }, { title: 'Chloroplast', description: 'The organelle.' }] });
const report_document = (title = 'Cell biology briefing') => ({ title, subtitle: 'A short briefing', kind: 'briefing', sections: [{ heading: 'Membranes', summary: 'Phospholipid bilayers control transport.', bullets: ['Fluid mosaic'] }, { heading: 'Organelles', summary: 'Compartments specialize work.', bullets: ['Mitochondria'] }], keyTerms: [{ term: 'ATP', definition: 'Energy currency.' }], questions: [{ question: 'What is ATP?', answer: 'Energy currency.' }] });
const video_document = () => ({ title: 'Cell overview', subtitle: 'A short explainer', style: 'editorial', slides: [1, 2, 3].map(n => ({ title: `Slide ${n}`, narration: 'Narration paragraph.', bullets: ['One'], visual: 'A cell.' })) });
const cards = n => Array.from({ length: n }, (_, i) => ({ question: `Question ${i}?`, answer: `Answer ${i}`, tag: 'Biology' }));
const error_code = fn => { try { fn(); return null; } catch (err) { return err.code ?? err.message; } };

test('every Studio kind saves with notebook ownership, ordered source references and settings, then survives a restart', () => {
  const notebook = make_notebook(owner);
  const sourceA = make_source(owner, { notebookId: notebook, filename: 'cells.pdf' });
  const sourceB = make_source(owner, { notebookId: notebook, filename: 'energy.pdf' });
  const scope = { notebookId: notebook, sourceIds: [sourceB, sourceA] };
  const saved = {};

  const notesId = randomUUID();
  saved.smartnotes = artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: notesId, title: 'Cells guide', description: 'A guide', topic: 'Cells', provider: 'ollama', model: 'test-model', settings: { length: 'standard', detail: 'in-depth', style: 'auto', palette: 'ocean', illustrations: true }, scope }, write_note(owner, notesId)).artifact;
  const podcastId = randomUUID();
  saved.podcast = artifacts.save_artifact(owner, { kind: 'podcast', payloadId: podcastId, title: 'Cells podcast', topic: 'Cells', settings: { style: 'deep-dive', length: 'short', ttsProvider: 'edge' }, scope }, write_podcast(owner, podcastId, 'Cells podcast')).artifact;
  const deck = flashcards.import_cards(token, { cards: cards(3) }, { title: 'Biology deck', topic: 'Biology', scope, settings: { difficulty: 'medium' } });
  saved.flashcards = artifacts.get_artifact(owner, deck.artifactId);
  saved.report = artifacts.get_artifact(owner, report.save_report(owner, 'Cells', 'briefing', report_document(), { scope }).artifactId);
  saved.video = artifacts.get_artifact(owner, video.save_video(owner, 'Cells', video_document(), { scope }).artifactId);
  saved.mindmap = artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'Cells map', topic: 'Cells', scope, content: map_content() }).artifact;
  saved.quiz = artifacts.save_artifact(owner, { kind: 'quiz', payloadId: randomUUID(), title: 'Cells quiz', topic: 'Cells', settings: { questionCount: 5 }, scope, content: quiz_content() }).artifact;

  for (const [kind, artifact] of Object.entries(saved)) {
    assert.equal(artifact.kind, kind);
    assert.equal(artifact.notebookId, notebook, `${kind} belongs to the selected notebook`);
    assert.equal(artifact.provenance, 'recorded');
    assert.deepEqual(artifact.sources.map(ref => [ref.id, ref.filename, ref.revision, ref.available]), [[sourceB, 'energy.pdf', 1, true], [sourceA, 'cells.pdf', 1, true]], `${kind} keeps ordered source provenance`);
    assert.equal(artifact.config.version, 1);
    assert.equal(artifact.config.topic, kind === 'flashcards' ? 'Biology' : 'Cells');
  }
  assert.equal(saved.smartnotes.config.model, 'test-model');
  assert.deepEqual(saved.smartnotes.config.settings, { length: 'standard', detail: 'in-depth', style: 'auto', palette: 'ocean', illustrations: true });
  assert.deepEqual(saved.podcast.config.settings, { style: 'deep-dive', length: 'short', ttsProvider: 'edge' });
  assert.deepEqual(saved.flashcards.config.settings, { difficulty: 'medium', count: 3, tag: 'Biology' });
  assert.equal(saved.flashcards.payload.cards.length, 3, 'deck payload lists its member cards');
  assert.equal(artifacts.get_artifact(owner, saved.smartnotes.id).downloadUrl, `/storage/smartnotes/${notesId}.pdf`);
  assert.equal(artifacts.get_artifact(owner, saved.podcast.id).downloadUrl, `/podcast/download/${podcastId}/podcast.mp3`);
  assert.equal(artifacts.get_artifact(owner, saved.podcast.id).payload.title, 'Cells podcast');
  assert.equal(JSON.stringify(artifacts.get_artifact(owner, saved.podcast.id).payload.script.starts), '[1]');
  assert.deepEqual(artifacts.get_artifact(owner, saved.mindmap.id).payload, map_content());
  assert.equal(saved.report.payload.title, 'Cell biology briefing');
  assert.equal(saved.video.payload.slides.length, 3);
  assert.equal(saved.report.downloadUrl, null);
  assert.equal(artifacts.get_artifact(owner, saved.smartnotes.id).payload, null, 'PDF bytes never enter the catalog');
  assert.equal(wdb.with_workspace_db(db => Number(db.prepare('SELECT COUNT(*) AS n FROM artifact_cards WHERE owner = ? AND artifact_id = ?').get(owner, deck.artifactId).n)), 3);

  const script = `
    const { owner_key } = await import(${JSON.stringify(dist('db/sqlite'))});
    const artifacts = await import(${JSON.stringify(dist('workspace/artifacts'))});
    await import(${JSON.stringify(dist('study/report'))});
    await import(${JSON.stringify(dist('study/video'))});
    await import(${JSON.stringify(dist('study/smartnotes'))});
    await import(${JSON.stringify(dist('audio/podcast'))});
    await import(${JSON.stringify(dist('study/flashcards'))});
    const out = {};
    for (const [label, token] of Object.entries(JSON.parse(process.argv[1]))) {
      const owner = owner_key(token);
      out[label] = { list: artifacts.list_artifacts(owner).items.map(item => item.kind).sort(), report: artifacts.list_artifacts(owner, { kind: 'report' }).items[0]?.title ?? null };
    }
    console.log(JSON.stringify(out));
  `;
  const restarted = spawnSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify({ owner: token, other: other_token })], { cwd: dir, encoding: 'utf8' });
  assert.equal(restarted.status, 0, restarted.stderr);
  const state = JSON.parse(restarted.stdout);
  assert.deepEqual(state.owner, { list: ['flashcards', 'mindmap', 'podcast', 'quiz', 'report', 'smartnotes', 'video'], report: 'Cell biology briefing' });
  assert.deepEqual(state.other, { list: [], report: null }, 'another owner sees nothing after restart');
  assert.deepEqual(artifacts.list_artifacts(other).items, []);
  assert.equal(error_code(() => artifacts.get_artifact(other, saved.report.id)), 'not_found');
  assert.equal(error_code(() => artifacts.delete_artifact(other, saved.report.id)), 'not_found');
  assert.equal(count_rows('reports.sqlite', 'reports'), 1);
});

test('foreign notebooks or sources, forbidden settings and citations for deleted or foreign sources are rejected', () => {
  const foreignSource = make_source(other, { filename: 'theirs.pdf' });
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'x', scope: { sourceIds: [foreignSource] }, content: map_content() })), 'not_found');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'x', scope: { notebookId: randomUUID() }, content: map_content() })), 'not_found');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'x', scope: { notebookId: make_notebook(other) }, content: map_content() })), 'not_found');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'x', content: { topic: '<script>alert(1)</script>', summary: 's', branches: map_content().branches } })), 'bad_request');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'quiz', payloadId: randomUUID(), title: 'x', content: { items: quiz_content().items.slice(0, 4) } })), 'bad_request');

  const reportsBefore = count_rows('reports.sqlite', 'reports');
  const bad_report = (settings, write = () => {}) => artifacts.save_artifact(owner, { kind: 'report', payloadId: randomUUID(), title: 'x', settings }, write);
  assert.equal(error_code(() => bad_report({ apiKey: 'secret' })), 'bad_request');
  assert.equal(error_code(() => bad_report({ style: 'editorial' })), 'bad_request', 'video-only settings are rejected for reports');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'video', payloadId: randomUUID(), title: 'x', settings: { kind: 'faq', narration: 'x'.repeat(600) } }, () => {})), 'bad_request');
  assert.equal(error_code(() => bad_report({}, ({ tx, schema }) => report.insert_report_in_tx(tx, schema, owner, randomUUID(), 't', 'faq', report_document()))), 'conflict', 'a payload written under a different id is rejected');
  assert.equal(count_rows('reports.sqlite', 'reports'), reportsBefore, 'rejected settings roll the payload back');
  assert.equal(error_code(() => bad_report({}, () => {})), 'conflict', 'a report whose payload was never written is rejected');
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'quiz', payloadId: randomUUID(), title: 'x', content: { items: quiz_content().items.map(item => ({ ...item, options: ['<script>', 'b', 'c', 'd'] })) } })), 'bad_request', 'HTML in generated content is rejected');

  const live = make_source(owner);
  const deleted = make_source(owner, { filename: 'gone.pdf', state: 'deleted' });
  const chunkLive = randomUUID(), chunkDeleted = randomUUID();
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => {
    const segment = tx.prepare("INSERT INTO source_segments (owner, source_id, segment, text) VALUES (?, ?, 1, 'plain text')");
    const insert = tx.prepare('INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char) VALUES (?, ?, ?, 1, 0, 0, 5)');
    segment.run(owner, live); segment.run(owner, deleted);
    insert.run(chunkLive, owner, live); insert.run(chunkDeleted, owner, deleted);
  }));
  const citation = (sourceId, chunkId) => ({ id: `E01-${sourceId.slice(0, 8)}`, sourceId, sourceRevision: 1, chunkId, filename: 'x.pdf', target: null, anchor: { kind: 'text', segment: 1, start: 0, end: 5 } });
  const saved = artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'Cited map', scope: { sourceIds: [live] }, citations: [citation(deleted, chunkDeleted), citation(foreignSource, chunkLive), citation(live, chunkLive)], content: map_content() }).artifact;
  assert.deepEqual(saved.citations.map(c => [c.sourceId, c.available, typeof c.excerpt]), [[live, true, 'string']], 'citations for deleted or foreign sources are never persisted');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => tx.prepare("UPDATE library_sources SET state = 'deleted', original = NULL, bytes = 0 WHERE owner = ? AND id = ?").run(owner, live)));
  assert.deepEqual(artifacts.get_artifact(owner, saved.id).citations.map(c => [c.sourceId, c.available, c.excerpt]), [[live, false, null]], 'a deleted source reads back unavailable without an excerpt');
  const renamed = artifacts.patch_artifact(owner, saved.id, { title: 'Renamed map', revision: saved.revision });
  assert.equal(renamed.citations.length, 1, 'metadata edits preserve original citations');
  const edited = artifacts.patch_artifact(owner, saved.id, { content: { ...map_content(), summary: 'Edited map' }, revision: renamed.revision });
  assert.deepEqual(edited.citations, [], 'edited content no longer carries generation citations');
  assert.equal(edited.sources[0].id, live, 'generation source provenance is retained');
});

test('rename and edit rules: optimistic revisions, typed content edits, read-only kinds and notebook moves', () => {
  const saved = report.save_report(owner, 'Enzymes', 'faq', report_document());
  const id = saved.artifactId;
  assert.equal(error_code(() => artifacts.patch_artifact(owner, id, { title: 'New', revision: 99 })), 'stale_revision');
  const renamed = artifacts.patch_artifact(owner, id, { title: 'Enzyme FAQ', description: 'Renamed', revision: 1 });
  assert.deepEqual([renamed.title, renamed.revision, renamed.description], ['Enzyme FAQ', 2, 'Renamed']);
  assert.equal(renamed.payload.title, report_document().title, 'metadata edits leave the payload alone');
  assert.equal(error_code(() => artifacts.patch_artifact(owner, id, { title: '', revision: 2 })), 'bad_request');
  assert.equal(error_code(() => artifacts.patch_artifact(owner, id, { title: '<b>bad</b>', revision: 2 })), 'bad_request');
  assert.equal(error_code(() => artifacts.patch_artifact(owner, id, { revision: 2 })), 'bad_request', 'at least one field is required');
  assert.equal(error_code(() => artifacts.patch_artifact(other, id, { title: 'Theirs', revision: 2 })), 'not_found');

  const edited = { ...artifacts.get_artifact(owner, id).payload, title: 'Edited' };
  const patched = artifacts.patch_artifact(owner, id, { revision: 2, content: edited });
  assert.deepEqual([patched.payload.title, patched.revision, report.get_report(owner, saved.id).report.title], ['Edited', 3, 'Edited']);
  assert.equal(error_code(() => artifacts.patch_artifact(owner, id, { revision: 3, content: { title: 'x' } })), 'bad_request', 'report content is validated by Zod');
  const vid = video.save_video(owner, 'Osmosis', video_document()).artifactId;
  assert.equal(error_code(() => artifacts.patch_artifact(owner, vid, { revision: 1, content: { slides: 'nope' } })), 'bad_request');
  assert.equal(artifacts.patch_artifact(owner, vid, { revision: 1, content: { ...artifacts.get_artifact(owner, vid).payload, title: 'Renamed video' } }).payload.title, 'Renamed video');

  const map = artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'Map', content: map_content() }).artifact;
  assert.equal(artifacts.patch_artifact(owner, map.id, { revision: 1, content: { ...map_content(), summary: 'Updated summary' } }).payload.summary, 'Updated summary');
  assert.equal(error_code(() => artifacts.patch_artifact(owner, map.id, { revision: 2, content: { topic: 'x' } })), 'bad_request');
  const quiz = artifacts.save_artifact(owner, { kind: 'quiz', payloadId: randomUUID(), title: 'Quiz', content: quiz_content() }).artifact;
  assert.equal(error_code(() => artifacts.patch_artifact(owner, quiz.id, { revision: 1, content: quiz_content() })), 'bad_request', 'quiz content is title/description-edit only');

  const notesId = randomUUID();
  const note = artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: notesId, title: 'Note' }, write_note(owner, notesId)).artifact;
  const podcastId = randomUUID();
  const show = artifacts.save_artifact(owner, { kind: 'podcast', payloadId: podcastId, title: 'Show' }, write_podcast(owner, podcastId)).artifact;
  const deck = artifacts.get_artifact(owner, flashcards.import_cards(token, { cards: cards(2) }, { title: 'Deck' }).artifactId);
  for (const target of [note, show, deck]) {
    assert.equal(error_code(() => artifacts.patch_artifact(owner, target.id, { revision: target.revision, content: {} })), 'bad_request', `${target.kind} content cannot be edited in place`);
    assert.equal(artifacts.patch_artifact(owner, target.id, { title: `Renamed ${target.kind}`, revision: target.revision }).title, `Renamed ${target.kind}`);
  }

  const destination = make_notebook(owner);
  const cited = artifacts.list_artifacts(owner, { kind: 'mindmap' }).items.find(item => item.sources.length > 0 && item.sources.every(source => source.available));
  assert.equal(error_code(() => artifacts.patch_artifact(owner, cited.id, { notebookId: destination, revision: cited.revision })), 'conflict', 'a move needs every referenced source linked to the destination');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => { for (const source of cited.sources) wdb.link_source_to_notebook_in_tx(tx, owner, destination, source.id); }));
  assert.equal(artifacts.patch_artifact(owner, cited.id, { notebookId: destination, revision: cited.revision }).notebookId, destination);
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => tx.prepare('UPDATE notebooks SET archived = 1 WHERE owner = ? AND id = ?').run(owner, destination)));
  assert.equal(error_code(() => artifacts.patch_artifact(owner, cited.id, { title: 'Nope', revision: cited.revision + 1 })), 'notebook_archived', 'archived notebooks are read-only');
  wdb.with_workspace_db(db => wdb.with_workspace_tx(db, tx => tx.prepare('UPDATE notebooks SET archived = NULL WHERE owner = ? AND id = ?').run(owner, destination)));
});

test('list filters by notebook and kind with opaque cursor pagination', () => {
  const all = artifacts.list_artifacts(owner);
  assert.ok(all.items.length > 5);
  const first = artifacts.list_artifacts(owner, { limit: 3 });
  assert.equal(first.items.length, 3); assert.ok(first.nextCursor);
  const rest = artifacts.list_artifacts(owner, { limit: 100, cursor: first.nextCursor });
  const ids = [...first.items, ...rest.items].map(item => item.id);
  assert.equal(new Set(ids).size, ids.length, 'cursor pages do not overlap');
  assert.deepEqual(ids, all.items.map(item => item.id));
  assert.ok(artifacts.list_artifacts(owner, { kind: 'quiz' }).items.length >= 1 && artifacts.list_artifacts(owner, { kind: 'quiz' }).items.every(item => item.kind === 'quiz'));
  assert.ok(artifacts.list_artifacts(owner, { kind: 'smartnotes' }).items.every(item => item.citationCount === 0 && !('citations' in item)));
  assert.equal(error_code(() => artifacts.list_artifacts(owner, { kind: 'nope' })), 'bad_request');
  assert.equal(error_code(() => artifacts.list_artifacts(owner, { limit: 101 })), 'bad_request');
  assert.equal(error_code(() => artifacts.list_artifacts(owner, { cursor: 'garbage!' })), 'bad_request');
  assert.equal(error_code(() => artifacts.list_artifacts(owner, { notebookId: randomUUID() })), 'not_found');
  const books = wdb.with_workspace_db(db => db.prepare('SELECT DISTINCT notebook_id FROM artifacts WHERE owner = ? AND deleted IS NULL').all(owner).map(row => row.notebook_id));
  assert.equal(books.reduce((sum, id) => sum + artifacts.list_artifacts(owner, { notebookId: id }).items.length, 0), ids.length);
});

test('delete via the new path removes payload and catalog together and honours revision checks', () => {
  const notesId = randomUUID();
  const note = artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: notesId, title: 'Doomed' }, write_note(owner, notesId)).artifact;
  assert.equal(error_code(() => artifacts.delete_artifact(owner, note.id, { revision: 5 })), 'stale_revision');
  assert.deepEqual(artifacts.delete_artifact(owner, note.id, { revision: 1 }), { id: note.id, kind: 'smartnotes', removed: true, tombstoned: false });
  assert.equal(wdb.with_workspace_db(db => db.prepare('SELECT 1 FROM artifacts WHERE owner = ? AND id = ?').get(owner, note.id)), undefined, 'catalog row is gone');
  const notes = storage_db('smartnotes.sqlite');
  try { assert.equal(notes.prepare('SELECT 1 FROM notes WHERE id = ?').get(notesId), undefined, 'PDF row is gone'); } finally { notes.close(); }
  assert.equal(error_code(() => artifacts.delete_artifact(owner, note.id)), 'not_found');

  const map = artifacts.save_artifact(owner, { kind: 'mindmap', payloadId: randomUUID(), title: 'Map', content: map_content() }).artifact;
  assert.equal(artifacts.delete_artifact(owner, map.id).removed, true);
  assert.equal(error_code(() => artifacts.get_artifact(owner, map.id)), 'not_found');
});

test('legacy open and delete paths delegate to the registry without orphaning payloads', () => {
  const reportsBefore = count_rows('reports.sqlite', 'reports');
  const legacyReport = report.save_report(owner, 'Legacy', 'faq', report_document());
  assert.equal(report.get_report(owner, legacyReport.id).title, 'Cell biology briefing');
  assert.equal(report.list_reports(owner).some(item => item.id === legacyReport.id), true);
  assert.equal(report.delete_report(owner, legacyReport.id), true);
  assert.deepEqual([count_rows('reports.sqlite', 'reports'), artifacts.find_artifact_by_payload(owner, 'report', legacyReport.id)], [reportsBefore, null]);
  assert.equal(report.delete_report(owner, legacyReport.id), false);
  assert.equal(report.delete_report(other, legacyReport.id), false);

  const videosBefore = count_rows('videos.sqlite', 'videos');
  const legacyVideo = video.save_video(owner, 'Legacy', video_document());
  assert.equal(video.get_video(owner, legacyVideo.id).slides, 3);
  assert.equal(video.delete_video(owner, legacyVideo.id), true);
  assert.deepEqual([count_rows('videos.sqlite', 'videos'), artifacts.find_artifact_by_payload(owner, 'video', legacyVideo.id)], [videosBefore, null]);

  const notesBefore = count_rows('smartnotes.sqlite', 'notes');
  const noteId = randomUUID();
  artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: noteId, title: 'Legacy note' }, write_note(owner, noteId));
  const listed = smartnotes.list_notes(token, null).files.find(file => file.id === noteId);
  assert.deepEqual([listed.id, listed.artifactId], [noteId, artifacts.find_artifact_by_payload(owner, 'smartnotes', noteId).id]);
  assert.ok(smartnotes.get_notes(token, noteId));
  assert.equal(smartnotes.delete_notes(other_token, noteId), false, 'another owner cannot delete it');
  assert.equal(smartnotes.delete_notes(token, noteId), true);
  assert.equal(count_rows('smartnotes.sqlite', 'notes'), notesBefore);
  assert.equal(artifacts.find_artifact_by_payload(owner, 'smartnotes', noteId), null);
  assert.equal(smartnotes.get_notes(token, noteId), null);
  assert.equal(smartnotes.delete_notes(token, randomUUID()), false);

  const podcastsBefore = [count_rows('podcasts.sqlite', 'podcasts'), count_rows('podcasts.sqlite', 'podcast_meta')];
  const pid = randomUUID();
  artifacts.save_artifact(owner, { kind: 'podcast', payloadId: pid, title: 'Legacy podcast' }, write_podcast(owner, pid, 'Legacy podcast'));
  const listedPodcast = podcast.list_podcasts(token, null).files.find(file => file.id === pid);
  assert.equal(listedPodcast.artifactId, artifacts.find_artifact_by_payload(owner, 'podcast', pid).id);
  assert.equal(listedPodcast.title, 'Legacy podcast');
  assert.equal(podcast.podcast_record(token, pid).title, 'Legacy podcast');
  assert.equal(podcast.delete_podcast(token, pid), true);
  assert.deepEqual([count_rows('podcasts.sqlite', 'podcasts'), count_rows('podcasts.sqlite', 'podcast_meta')], podcastsBefore);
  assert.equal(artifacts.find_artifact_by_payload(owner, 'podcast', pid), null);
  assert.equal(podcast.podcast_record(token, pid), null);
});

test('single-card deletes preserve SRS for the remaining deck; bulk delete removes member cards and reviews', () => {
  const reviews = () => count_rows('flashcards.sqlite', 'flashcard_reviews');
  const deck = flashcards.import_cards(token, { cards: cards(3) }, { title: 'SRS deck' });
  const [first, second, third] = deck.flashcards;
  flashcards.review_card(token, first.id, { rating: 'good' });
  flashcards.review_card(token, third.id, { rating: 'easy' });
  assert.equal(reviews(), 2);

  assert.equal(artifacts.patch_artifact(owner, deck.artifactId, { title: 'Renamed deck', revision: 1 }).title, 'Renamed deck');
  assert.equal(reviews(), 2, 'metadata edits never touch review schedules');
  assert.deepEqual(artifacts.get_artifact(owner, deck.artifactId).payload.cards.map(card => card.id), [first.id, second.id, third.id]);

  flashcards.delete_card(token, first.id);
  assert.equal(reviews(), 1, 'only the deleted card loses its schedule');
  const afterOne = artifacts.get_artifact(owner, deck.artifactId);
  assert.deepEqual(afterOne.payload.cards.map(card => card.id), [second.id, third.id]);
  assert.equal(afterOne.revision, 2, 'a membership change bumps the revision');
  assert.equal(flashcards.review_card(token, third.id, { rating: 'again' }).reps, 0, 'the surviving schedule continues');
  assert.equal(flashcards.list_cards(token).some(card => card.id === first.id), false);
  assert.equal(error_code(() => flashcards.review_card(token, first.id, { rating: 'good' })), 'not found');

  flashcards.delete_card(token, second.id); flashcards.delete_card(token, third.id);
  assert.equal(reviews(), 0);
  assert.equal(error_code(() => artifacts.get_artifact(owner, deck.artifactId)), 'not_found', 'an emptied deck leaves the saved list');

  const cardsBefore = count_rows('flashcards.sqlite', 'flashcards');
  const bulk = flashcards.import_cards(token, { cards: cards(2) }, { title: 'Bulk' });
  flashcards.review_card(token, bulk.flashcards[0].id, { rating: 'good' });
  assert.equal(artifacts.delete_artifact(owner, bulk.artifactId).removed, true);
  assert.deepEqual([count_rows('flashcards.sqlite', 'flashcards'), reviews()], [cardsBefore, 0], 'bulk delete removes owned member cards and reviews');

  const standaloneBefore = count_rows('flashcards.sqlite', 'flashcards');
  const standalone = flashcards.add_card(token, { question: 'Solo?', answer: 'Yes', tag: 'Solo' });
  assert.equal(artifacts.find_artifact_by_payload(owner, 'flashcards', standalone.id), null, 'new standalone cards keep the legacy behavior without a catalog row');
  assert.equal(wdb.with_workspace_db(db => Number(db.prepare('SELECT COUNT(*) AS n FROM artifact_cards WHERE owner = ? AND card_id = ?').get(owner, standalone.id).n)), 0);
  const plain = flashcards.import_cards(token, { cards: cards(1) });
  assert.equal(plain.artifactId, undefined);
  flashcards.delete_card(token, standalone.id);
  assert.equal(count_rows('flashcards.sqlite', 'flashcards'), standaloneBefore + 1, 'deleting the standalone card leaves only the plain import');
});

test('exam adapter hooks: attempts keep the payload and tombstone the saved entry; without attempts it is deleted', () => {
  const db = new DatabaseSync(join(dir, 'storage', 'examlab.sqlite'));
  db.exec('CREATE TABLE exams (id TEXT PRIMARY KEY, owner TEXT NOT NULL, questions TEXT NOT NULL); CREATE TABLE attempts (id TEXT PRIMARY KEY, exam_id TEXT NOT NULL, owner TEXT NOT NULL)');
  artifacts.register_payload_adapter('exam', {
    payloadDb: 'examlab',
    initialize: store => store.exec('CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY, owner TEXT NOT NULL, questions TEXT NOT NULL); CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, exam_id TEXT NOT NULL, owner TEXT NOT NULL)'),
    exists: (tx, schema, ownerId, id) => !!tx.prepare(`SELECT 1 FROM ${schema}.exams WHERE owner = ? AND id = ?`).get(ownerId, id),
    remove: (tx, schema, ownerId, id) => tx.prepare(`SELECT 1 FROM ${schema}.attempts WHERE owner = ? AND exam_id = ?`).get(ownerId, id)
      ? false
      : Number(tx.prepare(`DELETE FROM ${schema}.exams WHERE owner = ? AND id = ?`).run(ownerId, id).changes) > 0,
  });
  try {
    const examId = randomUUID();
    const exam = artifacts.save_artifact(owner, { kind: 'exam', payloadId: examId, title: 'Bonding basics', settings: { difficulty: 'medium', questionCount: 5, presetId: 'chemical-bonding' } },
      ({ tx, schema }) => tx.prepare(`INSERT INTO ${schema}.exams (id, owner, questions) VALUES (?, ?, '[]')`).run(examId, owner)).artifact;
    db.prepare('INSERT INTO attempts VALUES (?, ?, ?)').run(randomUUID(), examId, owner);
    assert.deepEqual(artifacts.delete_artifact(owner, exam.id), { id: exam.id, kind: 'exam', removed: false, tombstoned: true });
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM exams').get().n), 1, 'attempted exams keep their private payload for history');
    assert.deepEqual(artifacts.list_artifacts(owner, { kind: 'exam' }).items, [], 'tombstoned exams leave the saved list');
    assert.equal(error_code(() => artifacts.get_artifact(owner, exam.id)), 'not_found');
    assert.equal(artifacts.delete_artifact_by_payload(owner, 'exam', examId).tombstoned, true, 'repeat deletes are idempotent');
    db.exec('DELETE FROM attempts');
    assert.equal(artifacts.delete_artifact_by_payload(owner, 'exam', examId).removed, true);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM exams').get().n), 0);
    assert.equal(artifacts.delete_artifact_by_payload(owner, 'exam', randomUUID()), null);
  } finally { db.close(); }
});

test('rollback after payload failure: catalog faults and quota exhaustion leave no visible half artifact', () => {
  const notesBefore = count_rows('smartnotes.sqlite', 'notes');
  const catalogBefore = catalog_count(owner, 'smartnotes');
  const archived = make_notebook(owner, 1);
  const id = randomUUID();
  let wrote = false;
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: id, title: 'Half', scope: { notebookId: archived } }, (ctx) => { wrote = write_note(owner, id)(ctx); })), 'notebook_archived');
  assert.equal(wrote, true, 'the payload was written before the catalog check failed');
  assert.deepEqual([count_rows('smartnotes.sqlite', 'notes'), catalog_count(owner, 'smartnotes')], [notesBefore, catalogBefore], 'payload rolled back with the catalog row');
  assert.equal(artifacts.find_artifact_by_payload(owner, 'smartnotes', id), null);

  const dup = randomUUID();
  artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: dup, title: 'First' }, write_note(owner, dup));
  assert.equal(error_code(() => artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: dup, title: 'Second' }, write_note(owner, dup))), 'conflict');
  assert.equal(count_rows('smartnotes.sqlite', 'notes'), notesBefore + 1);

  process.env.PAGELM_FILE_BYTES_PER_KIND = '3';
  try {
    const quotaId = randomUUID();
    assert.throws(() => artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: quotaId, title: 'Too big' }, ({ tx, schema }) => {
      if (!sqlite.save_file_in_tx(tx, 'notes', owner, quotaId, new Uint8Array(4), { schema })) throw new Error('storage full');
    }), /storage full/);
    assert.equal(count_rows('smartnotes.sqlite', 'notes'), notesBefore + 1);
    assert.equal(artifacts.find_artifact_by_payload(owner, 'smartnotes', quotaId), null);
    const podcastsBefore = [count_rows('podcasts.sqlite', 'podcasts'), count_rows('podcasts.sqlite', 'podcast_meta')];
    const podcastId = randomUUID();
    assert.throws(() => artifacts.save_artifact(owner, { kind: 'podcast', payloadId: podcastId, title: 'Too big' }, ({ tx, schema }) => {
      if (!sqlite.save_file_in_tx(tx, 'podcasts', owner, podcastId, new Uint8Array(4), { schema })) throw new Error('storage full');
      tx.prepare(`INSERT INTO ${schema}.podcast_meta (id, owner, topic, title, summary, style, format_length, script, created) VALUES (?, ?, 't', 'Too big', '', 'explainer', 'standard', '{}', 1)`).run(podcastId, owner);
    }), /storage full/);
    assert.deepEqual([count_rows('podcasts.sqlite', 'podcasts'), count_rows('podcasts.sqlite', 'podcast_meta')], podcastsBefore, 'audio and show notes roll back together');
  } finally { delete process.env.PAGELM_FILE_BYTES_PER_KIND; }
});

test('pruning expired sessions removes their catalog rows in the same transaction and never orphans active artifacts', () => {
  const metaBefore = count_rows('podcasts.sqlite', 'podcast_meta');
  const expired_owner = sqlite.owner_key('a'.repeat(43));
  const sessions = new DatabaseSync(join(dir, 'storage', 'sessions.sqlite'));
  sessions.prepare('INSERT INTO sessions (id, expires) VALUES (?, ?)').run(expired_owner, Date.now() - 1000);
  sessions.close();
  const expiredNote = randomUUID(), expiredPodcast = randomUUID(), activeNote = randomUUID();
  artifacts.save_artifact(expired_owner, { kind: 'smartnotes', payloadId: expiredNote, title: 'Expired note' }, write_note(expired_owner, expiredNote));
  artifacts.save_artifact(expired_owner, { kind: 'podcast', payloadId: expiredPodcast, title: 'Expired podcast' }, write_podcast(expired_owner, expiredPodcast));
  const active = artifacts.save_artifact(owner, { kind: 'smartnotes', payloadId: activeNote, title: 'Active note' }, write_note(owner, activeNote)).artifact;
  assert.equal(artifacts.find_artifact_by_payload(expired_owner, 'smartnotes', expiredNote).title, 'Expired note');

  const run = (...args) => spawnSync(process.execPath, [join(root, 'src', 'scripts', 'prune-generated.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const dry = run();
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /dry run; no files deleted/);
  assert.ok(artifacts.find_artifact_by_payload(expired_owner, 'smartnotes', expiredNote), 'a dry run leaves everything untouched');
  const applied = run('--apply');
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(applied.stdout, /notes: expired 1 files/);
  assert.equal(artifacts.find_artifact_by_payload(expired_owner, 'smartnotes', expiredNote), null, 'a pruned payload takes its catalog row with it');
  assert.equal(artifacts.find_artifact_by_payload(expired_owner, 'podcast', expiredPodcast), null);
  assert.equal(count_rows('podcasts.sqlite', 'podcast_meta'), metaBefore);
  assert.equal(artifacts.get_artifact(owner, active.id).title, 'Active note', 'active artifacts survive pruning');
  const notes = storage_db('smartnotes.sqlite');
  const liveIds = notes.prepare('SELECT id FROM notes').all().map(row => row.id);
  notes.close();
  const referenced = wdb.with_workspace_db(db => db.prepare("SELECT payload_id FROM artifacts WHERE deleted IS NULL AND kind IN ('smartnotes', 'podcast')").all().map(row => row.payload_id));
  const podcasts = storage_db('podcasts.sqlite');
  const livePodcasts = podcasts.prepare('SELECT id FROM podcasts').all().map(row => row.id);
  podcasts.close();
  assert.deepEqual(referenced.filter(id => !liveIds.includes(id) && !livePodcasts.includes(id)), [], 'no catalog row points at a pruned payload');
});

test('legacy rows project to the default notebook with stable ids and known settings, without inventing citations', () => {
  const legacy_owner = sqlite.owner_key('b'.repeat(43));
  const oldNote = randomUUID(), oldPodcast = randomUUID(), oldCard = randomUUID();
  const notes = new DatabaseSync(join(dir, 'storage', 'smartnotes.sqlite'));
  notes.prepare('INSERT INTO notes (id, owner, pdf, created) VALUES (?, ?, ?, ?)').run(oldNote, legacy_owner, new Uint8Array(4), Date.UTC(2024, 0, 2));
  notes.close();
  const podcasts = new DatabaseSync(join(dir, 'storage', 'podcasts.sqlite'));
  podcasts.prepare('INSERT INTO podcasts (id, owner, audio, created) VALUES (?, ?, ?, ?)').run(oldPodcast, legacy_owner, new Uint8Array(4), Date.UTC(2024, 0, 3));
  podcasts.prepare(`INSERT INTO podcast_meta (id, owner, topic, title, summary, style, format_length, script, created) VALUES (?, ?, 'Old topic', 'Old show', '', 'debate', 'long', '{}', ?)`).run(oldPodcast, legacy_owner, Date.UTC(2024, 0, 3));
  podcasts.close();
  const cardsDb = new DatabaseSync(join(dir, 'storage', 'flashcards.sqlite'));
  cardsDb.prepare('INSERT INTO flashcards (owner, id, question, answer, tag, created) VALUES (?, ?, ?, ?, ?, ?)').run(legacy_owner, oldCard, 'Q', 'A', 'History', Date.UTC(2024, 0, 4));
  cardsDb.close();

  const first = artifacts.project_legacy_artifacts(legacy_owner, ['smartnotes', 'podcast', 'flashcards']);
  assert.deepEqual(first.map(result => [result.kind, result.projected, result.remaining]), [['smartnotes', 1, 0], ['podcast', 1, 0], ['flashcards', 1, 0]]);
  assert.deepEqual(artifacts.project_legacy_artifacts(legacy_owner, ['smartnotes', 'podcast', 'flashcards']).map(result => result.projected), [0, 0, 0], 'projection is idempotent');
  const items = artifacts.list_artifacts(legacy_owner).items;
  assert.equal(items.length, 3);
  assert.ok(items.every(item => item.provenance === 'legacy' && item.citationCount === 0));
  const defaultNotebook = wdb.with_workspace_db(db => wdb.ensure_default_notebook(db, legacy_owner).id);
  assert.ok(items.every(item => item.notebookId === defaultNotebook));
  const note = artifacts.get_artifact(legacy_owner, artifacts.find_artifact_by_payload(legacy_owner, 'smartnotes', oldNote).id);
  assert.equal(note.title, 'SmartNotes · 2024-01-02');
  assert.equal(note.downloadUrl, `/storage/smartnotes/${oldNote}.pdf`, 'old download URLs keep the legacy id');
  const show = artifacts.get_artifact(legacy_owner, artifacts.find_artifact_by_payload(legacy_owner, 'podcast', oldPodcast).id);
  assert.deepEqual([show.title, show.config.settings], ['Old show', { style: 'debate', length: 'long' }]);
  const card = artifacts.get_artifact(legacy_owner, artifacts.find_artifact_by_payload(legacy_owner, 'flashcards', oldCard).id);
  assert.deepEqual([card.title, card.payload.cards.map(item => item.id)], ['History', [oldCard]]);

  flashcards.delete_card('b'.repeat(43), oldCard);
  assert.equal(artifacts.find_artifact_by_payload(legacy_owner, 'flashcards', oldCard), null, 'deleting a legacy card removes its one-card group');
  assert.equal(smartnotes.delete_notes('b'.repeat(43), oldNote), true);
  assert.deepEqual(artifacts.list_artifacts(legacy_owner).items.map(item => item.kind), ['podcast']);
});
