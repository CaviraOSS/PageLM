import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-workspace-db-'));

let sqlite;
let schema;
let contracts;
let wdb;
let chatMod;
let sessionStoreMod;

before(async () => {
  process.chdir(dir);
  sqlite = await import('../dist/modules/db/sqlite.js');
  schema = await import('../dist/modules/db/workspace-schema.js');
  contracts = await import('../dist/modules/workspace/contracts.js');
  wdb = await import('../dist/modules/workspace/db.js');
  chatMod = await import('../dist/modules/next/chat.js');
  sessionStoreMod = await import('../dist/modules/auth/sessions.js');
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const tempDbPath = label => join(dir, `${label}-${randomUUID()}.sqlite`);

test('fresh DB migration creates all tables, columns, indexes, and verifies foreign_keys=ON', () => {
  const file = tempDbPath('fresh');
  const db = schema.open_workspace_db(file);
  try {
    assert.equal(Number(db.prepare('pragma foreign_keys').get()?.foreign_keys), 1);
    assert.equal(schema.get_workspace_schema_version(db), schema.WORKSPACE_SCHEMA_VERSION);

    const migrations = db.prepare('SELECT version, applied FROM workspace_migrations ORDER BY version').all();
    assert.deepEqual(migrations.map(m => Number(m.version)), [1, 2]);
    for (const row of migrations) {
      assert.ok(Number.isSafeInteger(Number(row.applied)) && Number(row.applied) > 0);
    }

    for (const [table, expectedCols] of Object.entries(schema.EXPECTED_WORKSPACE_TABLES)) {
      const cols = new Set(db.prepare(`pragma table_info(${table})`).all().map(c => String(c.name)));
      for (const col of expectedCols) {
        assert.ok(cols.has(col), `expected column ${table}.${col}`);
      }
    }

    const indexes = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map(r => String(r.name))
    );
    for (const expectedIndex of [
      'documents_id',
      'notebooks_one_default',
      'notebooks_owner_updated',
      'chats_owner_id',
      'notebook_chats_by_book',
      'library_sources_origin',
      'library_sources_owner_updated',
      'notebook_sources_by_source',
      'chat_sources_by_source',
      'notebook_progress_by_book',
      'source_segments_pdf_page',
      'artifacts_owner_book_updated',
      'artifacts_owner_kind_updated',
    ]) {
      assert.ok(indexes.has(expectedIndex), `expected index ${expectedIndex}`);
    }

    const integrity = schema.inspect_workspace_integrity(db);
    assert.equal(integrity.ok, true);
    assert.equal(integrity.schemaVersion, 2);
    assert.equal(integrity.foreignKeyViolations, 0);
    assert.equal(integrity.orphanDocuments, 0);
    assert.equal(integrity.nullIdDocuments, 0);
  } finally {
    db.close();
  }
});

test('baseline snapshot migration preserves existing chats, messages, documents, and embeddings', () => {
  const file = tempDbPath('baseline');
  const ownerA = sqlite.owner_key('token-baseline-a');
  const ownerB = sqlite.owner_key('token-baseline-b');
  const chatA = randomUUID();
  const chatB = randomUUID();
  const docA = randomUUID();
  const docB = randomUUID();

  const legacy = new DatabaseSync(file);
  try {
    legacy.exec(`
      CREATE TABLE chats (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX chats_owner ON chats(owner, at DESC);
      CREATE TABLE messages (seq INTEGER PRIMARY KEY, chat TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX messages_chat ON messages(chat, seq);
      CREATE TABLE documents (chat TEXT NOT NULL, filename TEXT NOT NULL, content TEXT NOT NULL, id TEXT);
      CREATE INDEX documents_chat ON documents(chat);
      CREATE UNIQUE INDEX documents_id ON documents(id);
      CREATE TABLE embeddings (document TEXT NOT NULL, fingerprint TEXT NOT NULL, chunk INTEGER NOT NULL, vector BLOB NOT NULL, PRIMARY KEY(document, fingerprint, chunk));
    `);
    legacy.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatA, ownerA, 'Physics 101', 1000);
    legacy.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatB, ownerB, 'History 201', 2000);
    legacy.prepare('INSERT INTO messages (chat, role, content, at) VALUES (?, ?, ?, ?)').run(chatA, 'user', 'What is momentum?', 1001);
    legacy.prepare('INSERT INTO messages (chat, role, content, at) VALUES (?, ?, ?, ?)').run(chatA, 'assistant', 'p = m * v', 1002);
    legacy.prepare('INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)').run(chatA, 'ch1.txt', 'Momentum notes', docA);
    legacy.prepare('INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)').run(chatB, 'roman.txt', 'Roman history', docB);
    legacy.prepare('INSERT INTO embeddings (document, fingerprint, chunk, vector) VALUES (?, ?, ?, ?)').run(docA, 'fp1', 0, new Uint8Array([1, 2, 3, 4]));
  } finally {
    legacy.close();
  }

  const db = schema.open_workspace_db(file);
  try {
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM chats').get().n), 2);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n), 2);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n), 2);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM embeddings').get().n), 1);

    const msgRows = db.prepare('SELECT content, citations_json FROM messages WHERE chat = ? ORDER BY seq').all(chatA);
    assert.deepEqual(msgRows.map(r => r.content), ['What is momentum?', 'p = m * v']);
    assert.deepEqual(msgRows.map(r => r.citations_json), [null, null]);

    const resA = wdb.backfill_owner_chat_baseline(db, ownerA, { now: 5000 });
    assert.equal(resA.defaultNotebook.title, 'General');
    assert.equal(resA.defaultNotebook.subject, 'General');
    assert.equal(resA.defaultNotebook.isDefault, true);
    assert.equal(resA.defaultNotebook.archivedAt, null);
    assert.equal(resA.assignedDocumentIds, 0);
    assert.equal(resA.linkedChats, 1);
    assert.equal(resA.remainingChats, 0);

    // Existing document IDs must be preserved verbatim.
    assert.equal(String(db.prepare('SELECT id FROM documents WHERE chat = ?').get(chatA).id), docA);
    assert.equal(String(db.prepare('SELECT id FROM documents WHERE chat = ?').get(chatB).id), docB);

    // Owner B's chat was not touched by owner A's backfill.
    assert.equal(wdb.get_owned_chat(db, ownerB, chatB)?.notebookId, null);
    const resB = wdb.backfill_owner_chat_baseline(db, ownerB, { now: 5001 });
    assert.equal(resB.linkedChats, 1);
    assert.notEqual(resA.defaultNotebook.id, resB.defaultNotebook.id);
  } finally {
    db.close();
  }
});

test('pre-documents.id DB migration assigns IDs only via owner join and counts orphans without claiming them', () => {
  const file = tempDbPath('pre-doc-id');
  const ownerA = sqlite.owner_key('token-predoc-a');
  const ownerB = sqlite.owner_key('token-predoc-b');
  const chatA1 = randomUUID();
  const chatA2 = randomUUID();
  const chatB1 = randomUUID();
  const missingChat = randomUUID();

  const legacy = new DatabaseSync(file);
  try {
    legacy.exec(`
      CREATE TABLE chats (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE messages (seq INTEGER PRIMARY KEY, chat TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE documents (chat TEXT NOT NULL, filename TEXT NOT NULL, content TEXT NOT NULL);
      CREATE TABLE embeddings (document TEXT NOT NULL, fingerprint TEXT NOT NULL, chunk INTEGER NOT NULL, vector BLOB NOT NULL, PRIMARY KEY(document, fingerprint, chunk));
    `);
    legacy.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatA1, ownerA, 'A1', 100);
    legacy.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatA2, ownerA, 'A2', 200);
    legacy.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatB1, ownerB, 'B1', 300);
    legacy.prepare('INSERT INTO documents (chat, filename, content) VALUES (?, ?, ?)').run(chatA1, 'a1.txt', 'doc a1');
    legacy.prepare('INSERT INTO documents (chat, filename, content) VALUES (?, ?, ?)').run(chatA2, 'a2.txt', 'doc a2');
    legacy.prepare('INSERT INTO documents (chat, filename, content) VALUES (?, ?, ?)').run(chatB1, 'b1.txt', 'doc b1');
    legacy.prepare('INSERT INTO documents (chat, filename, content) VALUES (?, ?, ?)').run(missingChat, 'orphan.txt', 'secret orphan');
    legacy.prepare('INSERT INTO messages (chat, role, content, at) VALUES (?, ?, ?, ?)').run(missingChat, 'user', 'orphan msg', 99);
  } finally {
    legacy.close();
  }

  const db = schema.open_workspace_db(file);
  try {
    // Batch size 1 tests resumable batched projection.
    const pass1 = wdb.backfill_owner_chat_baseline(db, ownerA, { batchSize: 1, now: 1000 });
    assert.equal(pass1.assignedDocumentIds, 1);
    assert.equal(pass1.linkedChats, 1);
    assert.equal(pass1.remainingDocuments, 1);
    assert.equal(pass1.remainingChats, 1);

    const pass2 = wdb.backfill_owner_chat_baseline(db, ownerA, { batchSize: 1, now: 1001 });
    assert.equal(pass2.defaultNotebook.id, pass1.defaultNotebook.id);
    assert.equal(pass2.assignedDocumentIds, 1);
    assert.equal(pass2.linkedChats, 1);
    assert.equal(pass2.remainingDocuments, 0);
    assert.equal(pass2.remainingChats, 0);

    // Owner A docs have UUIDs; owner B doc still null; orphan doc still null!
    const docA1 = db.prepare('SELECT id FROM documents WHERE chat = ?').get(chatA1);
    const docA2 = db.prepare('SELECT id FROM documents WHERE chat = ?').get(chatA2);
    const docB1 = db.prepare('SELECT id FROM documents WHERE chat = ?').get(chatB1);
    const docOrphan = db.prepare('SELECT id FROM documents WHERE chat = ?').get(missingChat);
    assert.ok(contracts.is_uuid(docA1.id));
    assert.ok(contracts.is_uuid(docA2.id));
    assert.notEqual(docA1.id, docA2.id);
    assert.equal(docB1.id, null);
    assert.equal(docOrphan.id, null);

    // Backfill owner B; orphan STILL remains unclaimed (id IS NULL).
    const passB = wdb.backfill_owner_chat_baseline(db, ownerB, { now: 1002 });
    assert.equal(passB.assignedDocumentIds, 1);
    assert.equal(passB.linkedChats, 1);
    assert.equal(db.prepare('SELECT id FROM documents WHERE chat = ?').get(missingChat).id, null);

    // Integrity check reports non-sensitive counts only.
    const report = schema.inspect_workspace_integrity(db);
    assert.equal(report.ok, true);
    assert.equal(report.orphanDocuments, 1);
    assert.equal(report.nullIdDocuments, 1);
    assert.equal(report.orphanMessages, 1);
  } finally {
    db.close();
  }
});

test('restart idempotence, unknown higher schema version rejection, and schema corruption detection', () => {
  const file = tempDbPath('idempotent');
  const db1 = schema.open_workspace_db(file, { now: () => 123456 });
  const initialRows = db1.prepare('SELECT version, applied FROM workspace_migrations ORDER BY version').all();
  db1.close();

  // Simulated restart: re-open and re-run ensure_workspace_schema.
  const db2 = schema.open_workspace_db(file, { now: () => 999999 });
  try {
    const status = schema.ensure_workspace_schema(db2, { now: () => 999999 });
    assert.deepEqual(status.applied, []);
    assert.deepEqual(status.existing, [1, 2]);
    const afterRows = db2.prepare('SELECT version, applied FROM workspace_migrations ORDER BY version').all();
    assert.deepEqual(afterRows, initialRows);

    // Unknown higher version fails explicitly.
    db2.prepare('INSERT INTO workspace_migrations (version, applied) VALUES (?, ?)').run(99, 555);
    assert.throws(
      () => schema.ensure_workspace_schema(db2),
      err => err instanceof schema.WorkspaceSchemaVersionError && err.foundVersion === 99 && err.maxSupported === 2
    );
    db2.prepare('DELETE FROM workspace_migrations WHERE version = 99').run();

    // Corrupted schema (missing table while migrations table claims v2) fails validation.
    db2.exec('DROP TABLE artifact_cards');
    assert.throws(
      () => schema.ensure_workspace_schema(db2),
      err => err instanceof schema.WorkspaceSchemaValidationError && /artifact_cards/.test(err.message)
    );
  } finally {
    db2.close();
  }
});

test('failpoint crash/rollback leaves no partial migration DDL and resumes cleanly', () => {
  const file = tempDbPath('failpoint');

  // Crash during migration 1 after DDL (before recording version 1).
  assert.throws(
    () => schema.open_workspace_db(file, {
      onMigrationStep(version, phase) {
        if (version === 1 && phase === 'after_ddl') throw new Error('simulated crash in 001');
      },
    }),
    /simulated crash in 001/
  );

  const check1 = sqlite.open_db('chats.sqlite', file);
  try {
    assert.equal(schema.get_workspace_schema_version(check1), 0);
    assert.equal(
      check1.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notebooks'").get(),
      undefined
    );
  } finally {
    check1.close();
  }

  // Crash during migration 2 before recording version 2 -> version 1 stays committed, version 2 rolls back fully!
  assert.throws(
    () => schema.open_workspace_db(file, {
      onMigrationStep(version, phase) {
        if (version === 2 && phase === 'before_record') throw new Error('simulated crash in 002');
      },
    }),
    /simulated crash in 002/
  );

  const check2 = sqlite.open_db('chats.sqlite', file);
  try {
    assert.equal(schema.get_workspace_schema_version(check2), 1);
    assert.ok(check2.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notebooks'").get());
    assert.equal(
      check2.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'artifacts'").get(),
      undefined
    );
    const msgCols = check2.prepare('pragma table_info(messages)').all().map(c => String(c.name));
    assert.ok(!msgCols.includes('citations_json'), 'citations_json alteration must roll back on crash');
  } finally {
    check2.close();
  }

  // Clean recovery completes migration 2.
  const db3 = schema.open_workspace_db(file);
  try {
    assert.equal(schema.get_workspace_schema_version(db3), 2);
    schema.validate_workspace_schema(db3);
  } finally {
    db3.close();
  }
});

test('multi-file attached transactions reject WAL without altering journal mode and roll back atomically on failpoint', () => {
  const mainFile = tempDbPath('attach-main');
  const notesFile = tempDbPath('attach-notes');
  const learningFile = tempDbPath('attach-learning');
  const owner = sqlite.owner_key('token-attach');
  const initNotes = db => {
    db.exec('CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, owner TEXT NOT NULL, pdf BLOB NOT NULL, created INTEGER NOT NULL)');
  };
  const initLearning = db => {
    db.exec('CREATE TABLE IF NOT EXISTS learning_events (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, topic TEXT NOT NULL, score INTEGER, total INTEGER, detail TEXT, created INTEGER NOT NULL)');
  };

  // Seed default notebook on main.
  const nb = wdb.with_workspace_db(db => wdb.ensure_default_notebook(db, owner, 1000), mainFile);

  // 1. Atomic multi-DB commit succeeds across chats + smartnotes + learning.
  const payloadId1 = randomUUID();
  const artifactId1 = randomUUID();
  const eventId1 = randomUUID();
  wdb.with_workspace_attached_tx(
    {
      mainOverridePath: mainFile,
      payload: { key: 'smartnotes', initialize: initNotes, overridePath: notesFile },
      learning: { initialize: initLearning, overridePath: learningFile },
    },
    (tx, schemas) => {
      const saved = sqlite.save_file_in_tx(tx, 'notes', owner, payloadId1, new Uint8Array([37, 80, 68, 70]), {
        schema: schemas.payload,
        created: 2000,
      });
      assert.equal(saved, true);
      tx.prepare(
        `INSERT INTO main.artifacts
         (id, owner, notebook_id, kind, payload_id, title, description, legacy, config_json, payload_json, citations_json, revision, created, updated, deleted)
         VALUES (?, ?, ?, 'smartnotes', ?, 'Physics Notes', '', 0, '{"version":1,"settings":{}}', NULL, '[]', 1, 2000, 2000, NULL)`
      ).run(artifactId1, owner, nb.id, payloadId1);
      tx.prepare(
        `INSERT INTO ${schemas.learning}.learning_events (id, owner, kind, topic, score, total, detail, created)
         VALUES (?, ?, 'notes', 'Physics', NULL, NULL, 'Saved notes', 2000)`
      ).run(eventId1, owner);
      tx.prepare(
        'INSERT INTO main.notebook_progress (owner, event_id, notebook_id) VALUES (?, ?, ?)'
      ).run(owner, eventId1, nb.id);
    }
  );

  // Verify all 3 stores received their rows.
  const verifyNotes = sqlite.open_db('smartnotes.sqlite', notesFile);
  assert.equal(Number(verifyNotes.prepare('SELECT COUNT(*) AS n FROM notes WHERE id = ?').get(payloadId1).n), 1);
  verifyNotes.close();

  // 2. Failpoint right before COMMIT rolls back ALL 3 databases atomically.
  const payloadId2 = randomUUID();
  const artifactId2 = randomUUID();
  const eventId2 = randomUUID();
  assert.throws(
    () => wdb.with_workspace_attached_tx(
      {
        mainOverridePath: mainFile,
        payload: { key: 'smartnotes', initialize: initNotes, overridePath: notesFile },
        learning: { initialize: initLearning, overridePath: learningFile },
        beforeCommit() {
          throw new Error('simulated crash before commit');
        },
      },
      (tx, schemas) => {
        sqlite.save_file_in_tx(tx, 'notes', owner, payloadId2, new Uint8Array([1, 2, 3]), {
          schema: schemas.payload,
          created: 3000,
        });
        tx.prepare(
          `INSERT INTO main.artifacts
           (id, owner, notebook_id, kind, payload_id, title, description, legacy, config_json, payload_json, citations_json, revision, created, updated, deleted)
           VALUES (?, ?, ?, 'smartnotes', ?, 'Should Rollback', '', 0, '{"version":1,"settings":{}}', NULL, '[]', 1, 3000, 3000, NULL)`
        ).run(artifactId2, owner, nb.id, payloadId2);
        tx.prepare(
          `INSERT INTO ${schemas.learning}.learning_events (id, owner, kind, topic, score, total, detail, created)
           VALUES (?, ?, 'notes', 'Ghost', NULL, NULL, NULL, 3000)`
        ).run(eventId2, owner);
      }
    ),
    /simulated crash before commit/
  );

  const checkNotes = sqlite.open_db('smartnotes.sqlite', notesFile);
  assert.equal(Number(checkNotes.prepare('SELECT COUNT(*) AS n FROM notes WHERE id = ?').get(payloadId2).n), 0);
  checkNotes.close();
  const checkLearning = sqlite.open_db('learning.sqlite', learningFile);
  assert.equal(Number(checkLearning.prepare('SELECT COUNT(*) AS n FROM learning_events WHERE id = ?').get(eventId2).n), 0);
  checkLearning.close();
  wdb.with_workspace_db(db => {
    assert.equal(wdb.get_owned_artifact_row(db, owner, artifactId2), null);
  }, mainFile);

  // 3. WAL mode on an attached DB is rejected WITHOUT mutating the operator's WAL mode!
  const walDb = sqlite.open_db('smartnotes.sqlite', notesFile);
  walDb.exec('PRAGMA journal_mode = WAL');
  assert.equal(String(walDb.prepare('PRAGMA journal_mode').get().journal_mode).toLowerCase(), 'wal');
  walDb.close();

  const payloadId3 = randomUUID();
  assert.throws(
    () => wdb.with_workspace_attached_tx(
      {
        mainOverridePath: mainFile,
        payload: { key: 'smartnotes', initialize: initNotes, overridePath: notesFile },
      },
      (tx, schemas) => {
        sqlite.save_file_in_tx(tx, 'notes', owner, payloadId3, new Uint8Array([9, 9]), { schema: schemas.payload });
      }
    ),
    err => err instanceof sqlite.UnsafeStorageModeError && err.code === 'unsafe_storage_mode' && err.status === 503
  );

  // Confirm WAL mode was NOT silently changed and no write occurred.
  const walVerify = sqlite.open_db('smartnotes.sqlite', notesFile);
  assert.equal(String(walVerify.prepare('PRAGMA journal_mode').get().journal_mode).toLowerCase(), 'wal');
  assert.equal(Number(walVerify.prepare('SELECT COUNT(*) AS n FROM notes WHERE id = ?').get(payloadId3).n), 0);
  walVerify.close();

  // 3b. WAL mode on main chats.sqlite is also rejected without mutating journal mode!
  const mainWalFile = tempDbPath('attach-main-wal');
  const mw = schema.open_workspace_db(mainWalFile);
  mw.exec('PRAGMA journal_mode = WAL');
  mw.close();
  assert.throws(
    () => wdb.with_workspace_attached_tx(
      {
        mainOverridePath: mainWalFile,
        learning: { initialize: initLearning, overridePath: learningFile },
      },
      () => {}
    ),
    err => err instanceof sqlite.UnsafeStorageModeError && err.schema === 'main' && err.journalMode.toLowerCase() === 'wal'
  );
  const mwCheck = sqlite.open_db('chats.sqlite', mainWalFile);
  assert.equal(String(mwCheck.prepare('PRAGMA journal_mode').get().journal_mode).toLowerCase(), 'wal');
  mwCheck.close();

  // 4. Reject non-allowlisted payload DB key & reject async callbacks inside transactions.
  assert.throws(
    () => wdb.with_workspace_attached_tx(
      { mainOverridePath: mainFile, payload: { key: 'arbitrary' } },
      () => {}
    ),
    /not allowlisted/
  );
  assert.throws(
    () => wdb.with_workspace_db(db => wdb.with_workspace_tx(db, async () => 'nope'), mainFile),
    /must be synchronous/
  );
});

test('FK integrity, CHECK constraints, cross-owner rejection, cascades, and scoped source/chat helpers', () => {
  const file = tempDbPath('fk-integrity');
  const db = schema.open_workspace_db(file);
  const ownerA = sqlite.owner_key('token-owner-a');
  const ownerB = sqlite.owner_key('token-owner-b');

  try {
    const nbA1 = wdb.ensure_default_notebook(db, ownerA, 100);
    const nbB1 = wdb.ensure_default_notebook(db, ownerB, 100);

    // Cannot insert a second default notebook for ownerA.
    assert.throws(() => {
      db.prepare(
        'INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 1, 101, 101, NULL)'
      ).run(randomUUID(), ownerA, 'General 2', 'General');
    }, err => sqlite.is_sqlite_constraint_error(err));

    // Cannot archive default notebook.
    assert.throws(() => {
      db.prepare('UPDATE notebooks SET archived = 200 WHERE id = ?').run(nbA1.id);
    }, err => sqlite.is_sqlite_constraint_error(err));

    // Create a second active notebook and an archived notebook for ownerA.
    const nbA2Id = randomUUID();
    const nbAArchivedId = randomUUID();
    db.prepare(
      'INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 0, 110, 110, NULL)'
    ).run(nbA2Id, ownerA, 'Organic Chem', 'Chemistry');
    db.prepare(
      'INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 0, 120, 120, 130)'
    ).run(nbAArchivedId, ownerA, 'Old Term', 'Biology');

    // Create chats & sources for ownerA and ownerB.
    const chatA = randomUUID();
    const chatB = randomUUID();
    db.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatA, ownerA, 'Chem Q', 150);
    db.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatB, ownerB, 'Other Q', 150);

    const srcA1 = randomUUID();
    const srcA2 = randomUUID();
    const srcAPending = randomUUID();
    const srcB1 = randomUUID();
    const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]);
    db.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, 'alkenes.pdf', 'application/pdf', 'upload', NULL, NULL, 'ready', ?, ?, 12, 1, 150, 150)`
    ).run(srcA1, ownerA, pdfBytes, pdfBytes.length);
    db.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, 'notes.txt', 'text/plain', 'upload', NULL, NULL, 'ready', NULL, 0, NULL, 1, 151, 151)`
    ).run(srcA2, ownerA);
    db.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, 'stub.pdf', 'application/pdf', 'planner', 'task-file-1', 'task-1', 'pending', NULL, 0, NULL, 1, 152, 152)`
    ).run(srcAPending, ownerA);
    db.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, 'secret-b.pdf', 'application/pdf', 'upload', NULL, NULL, 'ready', NULL, 0, 5, 1, 153, 153)`
    ).run(srcB1, ownerB);

    // CHECK constraint: bytes must match length(original).
    assert.throws(() => {
      db.prepare(
        `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, created, updated)
         VALUES (?, ?, 'bad.pdf', 'application/pdf', 'upload', 'ready', NULL, 42, 1, 1)`
      ).run(randomUUID(), ownerA);
    }, err => sqlite.is_sqlite_constraint_error(err));

    // CHECK constraint: invalid JSON in messages.citations_json and artifacts.config_json rejected.
    assert.throws(() => {
      db.prepare('INSERT INTO messages (chat, role, content, at, citations_json) VALUES (?, ?, ?, ?, ?)').run(
        chatA, 'assistant', 'hi', 160, '{not valid json'
      );
    }, err => sqlite.is_sqlite_constraint_error(err));

    // Cross-owner FK rejections at raw SQLite level!
    assert.throws(() => {
      db.prepare('INSERT INTO notebook_chats (owner, notebook_id, chat_id) VALUES (?, ?, ?)').run(ownerA, nbB1.id, chatA);
    }, err => sqlite.is_sqlite_constraint_error(err));
    assert.throws(() => {
      db.prepare('INSERT INTO notebook_chats (owner, notebook_id, chat_id) VALUES (?, ?, ?)').run(ownerA, nbA1.id, chatB);
    }, err => sqlite.is_sqlite_constraint_error(err));
    assert.throws(() => {
      db.prepare('INSERT INTO notebook_sources (owner, notebook_id, source_id, added, updated) VALUES (?, ?, ?, 1, 1)').run(ownerA, nbA1.id, srcB1);
    }, err => sqlite.is_sqlite_constraint_error(err));
    assert.throws(() => {
      db.prepare('INSERT INTO chat_sources (owner, chat_id, source_id, attached) VALUES (?, ?, ?, 1)').run(ownerA, chatA, srcB1);
    }, err => sqlite.is_sqlite_constraint_error(err));
    assert.throws(() => {
      db.prepare('INSERT INTO notebook_progress (owner, event_id, notebook_id) VALUES (?, ?, ?)').run(ownerA, randomUUID(), nbB1.id);
    }, err => sqlite.is_sqlite_constraint_error(err));
    assert.throws(() => {
      db.prepare('INSERT INTO source_segments (owner, source_id, segment, page, label, text) VALUES (?, ?, 1, 1, NULL, ?)').run(ownerA, srcB1, 'nope');
    }, err => sqlite.is_sqlite_constraint_error(err));

    // Owner-scoped helpers enforce 404 on foreign IDs and 409 on archived notebooks.
    assert.equal(wdb.get_owned_notebook(db, ownerA, nbB1.id), null);
    assert.throws(
      () => wdb.require_owned_notebook(db, ownerA, nbB1.id),
      err => err instanceof contracts.WorkspaceError && err.status === 404
    );
    assert.throws(
      () => wdb.require_owned_notebook(db, ownerA, nbAArchivedId, { requireActive: true }),
      err => err instanceof contracts.WorkspaceError && err.status === 409 && err.code === 'notebook_archived'
    );

    // Share srcA1 across two notebooks with distinct instructions & independent instructionsRev.
    const link1 = wdb.with_workspace_tx(db, tx => {
      wdb.link_chat_to_notebook_in_tx(tx, ownerA, nbA1.id, chatA);
      const ns1 = wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA1.id, srcA1, { instructions: 'Focus on definitions', now: 200 });
      wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA1.id, srcA2, { instructions: 'Ignore appendix', now: 200 });
      wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA1.id, srcAPending, { now: 200 });
      const ns2 = wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA2Id, srcA1, { instructions: 'Focus on reaction mechanisms', now: 201 });
      const ns2Updated = wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA2Id, srcA1, { instructions: 'Focus on stereochemistry', now: 202 });
      wdb.attach_source_to_chat_in_tx(tx, ownerA, chatA, srcA1, 205);
      return { ns1, ns2, ns2Updated };
    });
    assert.equal(link1.ns1.instructions, 'Focus on definitions');
    assert.equal(link1.ns1.instructionsRev, 1);
    assert.equal(link1.ns2.instructionsRev, 1);
    assert.equal(link1.ns2Updated.instructions, 'Focus on stereochemistry');
    assert.equal(link1.ns2Updated.instructionsRev, 2);

    // resolve_scoped_sources preserves order, checks notebook membership + ready state, rejects foreign/pending/unlinked.
    const resolved = wdb.resolve_scoped_sources(db, ownerA, nbA1.id, [srcA2, srcA1]);
    assert.deepEqual(resolved.map(s => s.id), [srcA2, srcA1]);
    assert.equal(resolved[1].instructions, 'Focus on definitions');
    assert.equal(resolved[1].hasOriginal, true);

    assert.throws(
      () => wdb.resolve_scoped_sources(db, ownerA, nbA1.id, [srcAPending]),
      err => err instanceof contracts.WorkspaceError && err.status === 404
    );
    assert.throws(
      () => wdb.resolve_scoped_sources(db, ownerA, nbA1.id, [srcB1]),
      err => err instanceof contracts.WorkspaceError && err.status === 404
    );
    assert.throws(
      () => wdb.resolve_scoped_sources(db, ownerA, nbA2Id, [srcA2]),
      err => err instanceof contracts.WorkspaceError && err.status === 404
    );

    // Moving chatA to nbA2 succeeds because srcA1 IS linked to nbA2; attaching srcA2 blocks move with 409!
    wdb.with_workspace_tx(db, tx => {
      wdb.attach_source_to_chat_in_tx(tx, ownerA, chatA, srcA2, 210);
    });
    assert.throws(
      () => wdb.with_workspace_tx(db, tx => wdb.move_chat_notebook_in_tx(tx, ownerA, chatA, nbA2Id)),
      err => err instanceof contracts.WorkspaceError && err.status === 409 && err.code === 'conflict'
    );
    // Explicitly link srcA2 to nbA2 -> now chat move succeeds!
    wdb.with_workspace_tx(db, tx => {
      wdb.link_source_to_notebook_in_tx(tx, ownerA, nbA2Id, srcA2, { now: 215 });
      wdb.move_chat_notebook_in_tx(tx, ownerA, chatA, nbA2Id);
    });
    assert.equal(wdb.get_owned_chat(db, ownerA, chatA)?.notebookId, nbA2Id);
    assert.equal(wdb.count_active_chats_using_source(db, ownerA, nbA2Id, srcA1), 1);

    // Cascade tests: source -> segment -> chunk -> vector; chat -> notebook_chats & chat_sources.
    const chunkId = randomUUID();
    db.prepare('INSERT INTO source_segments (owner, source_id, segment, page, label, text) VALUES (?, ?, 1, 1, ?, ?)').run(
      ownerA, srcA1, 'p. 1', 'Markovnikov rule'
    );
    db.prepare('INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char) VALUES (?, ?, ?, 1, 0, 0, 16)').run(
      chunkId, ownerA, srcA1
    );
    db.prepare('INSERT INTO source_vectors (chunk_id, fingerprint, vector) VALUES (?, ?, ?)').run(
      chunkId, 'v1', new Uint8Array([1, 2, 3, 4])
    );

    // Invalid chunk span (end_char <= start_char) rejected.
    assert.throws(() => {
      db.prepare('INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char) VALUES (?, ?, ?, 1, 1, 10, 10)').run(
        randomUUID(), ownerA, srcA1
      );
    }, err => sqlite.is_sqlite_constraint_error(err));

    // Deleting chatA cascades notebook_chats and chat_sources.
    db.prepare('DELETE FROM chats WHERE owner = ? AND id = ?').run(ownerA, chatA);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM notebook_chats WHERE chat_id = ?').get(chatA).n), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM chat_sources WHERE chat_id = ?').get(chatA).n), 0);

    // Artifact cross-owner FK rejections & cascade to artifact_sources and artifact_cards.
    const artA = randomUUID();
    assert.throws(() => {
      db.prepare(
        `INSERT INTO artifacts (id, owner, notebook_id, kind, payload_id, title, legacy, config_json, created, updated)
         VALUES (?, ?, ?, 'flashcards', ?, 'Bad Cross Owner', 0, '{"version":1,"settings":{}}', 1, 1)`
      ).run(randomUUID(), ownerA, nbB1.id, randomUUID());
    }, err => sqlite.is_sqlite_constraint_error(err));

    db.prepare(
      `INSERT INTO artifacts (id, owner, notebook_id, kind, payload_id, title, legacy, config_json, created, updated)
       VALUES (?, ?, ?, 'flashcards', ?, 'Chem Deck', 0, '{"version":1,"settings":{}}', 1, 1)`
    ).run(artA, ownerA, nbA1.id, randomUUID());

    // Cross-owner source on artifact_sources rejected.
    assert.throws(() => {
      db.prepare(
        `INSERT INTO artifact_sources (owner, artifact_id, source_id, ordinal, filename_at_generation, source_revision, instructions_rev)
         VALUES (?, ?, ?, 0, 'secret-b.pdf', 1, 1)`
      ).run(ownerA, artA, srcB1);
    }, err => sqlite.is_sqlite_constraint_error(err));

    db.prepare(
      `INSERT INTO artifact_sources (owner, artifact_id, source_id, ordinal, filename_at_generation, source_revision, instructions_rev)
       VALUES (?, ?, ?, 0, 'alkenes.pdf', 1, 1)`
    ).run(ownerA, artA, srcA1);
    db.prepare('INSERT INTO artifact_cards (owner, artifact_id, card_id) VALUES (?, ?, ?)').run(ownerA, artA, randomUUID());

    // Deleting artifact cascades artifact_sources and artifact_cards.
    db.prepare('DELETE FROM artifacts WHERE owner = ? AND id = ?').run(ownerA, artA);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM artifact_sources WHERE artifact_id = ?').get(artA).n), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM artifact_cards WHERE artifact_id = ?').get(artA).n), 0);

    // Deleting source cascades segments -> chunks -> vectors.
    db.prepare('DELETE FROM notebook_sources WHERE owner = ? AND source_id = ?').run(ownerA, srcA1);
    db.prepare('DELETE FROM library_sources WHERE owner = ? AND id = ?').run(ownerA, srcA1);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM source_segments WHERE source_id = ?').get(srcA1).n), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM source_chunks WHERE source_id = ?').get(srcA1).n), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM source_vectors WHERE chunk_id = ?').get(chunkId).n), 0);

    // Savepoint partial rollback works inside an outer transaction.
    wdb.with_workspace_tx(db, tx => {
      assert.throws(() => {
        wdb.with_workspace_savepoint(tx, 'sp_inner', inner => {
          inner.prepare('INSERT INTO notebook_progress (owner, event_id, notebook_id) VALUES (?, ?, ?)').run(ownerA, 'ev-rollback', nbA1.id);
          throw new Error('inner fail');
        });
      }, /inner fail/);
      tx.prepare('INSERT INTO notebook_progress (owner, event_id, notebook_id) VALUES (?, ?, ?)').run(ownerA, 'ev-keep', nbA1.id);
    });
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM notebook_progress WHERE event_id = 'ev-rollback'").get().n), 0);
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM notebook_progress WHERE event_id = 'ev-keep'").get().n), 1);
  } finally {
    db.close();
  }
});

test('concurrent multi-process initialization yields stable schema, default notebook ID, and document UUIDs', async () => {
  const file = tempDbPath('concurrent');
  const owner = sqlite.owner_key('token-concurrent');
  const chatId = randomUUID();

  // Seed a pre-doc-ID database before concurrent workers race on it.
  const seed = new DatabaseSync(file);
  try {
    seed.exec(`
      CREATE TABLE chats (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE messages (seq INTEGER PRIMARY KEY, chat TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE documents (chat TEXT NOT NULL, filename TEXT NOT NULL, content TEXT NOT NULL);
      CREATE TABLE embeddings (document TEXT NOT NULL, fingerprint TEXT NOT NULL, chunk INTEGER NOT NULL, vector BLOB NOT NULL, PRIMARY KEY(document, fingerprint, chunk));
    `);
    seed.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatId, owner, 'Race chat', 500);
    seed.prepare('INSERT INTO documents (chat, filename, content) VALUES (?, ?, ?)').run(chatId, 'race.txt', 'hello world');
  } finally {
    seed.close();
  }

  const workerScript = `
    import { open_workspace_db } from ${JSON.stringify(join(root, 'dist/modules/db/workspace-schema.js'))};
    import { backfill_owner_chat_baseline } from ${JSON.stringify(join(root, 'dist/modules/workspace/db.js'))};
    const db = open_workspace_db(process.env.TEST_DB_FILE);
    try {
      const res = backfill_owner_chat_baseline(db, process.env.TEST_OWNER);
      const doc = db.prepare('SELECT id FROM documents WHERE chat = ?').get(process.env.TEST_CHAT_ID);
      console.log(JSON.stringify({ notebookId: res.defaultNotebook.id, docId: String(doc.id) }));
    } finally {
      db.close();
    }
  `;

  const runWorker = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', workerScript], {
      cwd: dir,
      env: { ...process.env, TEST_DB_FILE: file, TEST_OWNER: owner, TEST_CHAT_ID: chatId },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', chunk => { out += chunk.toString(); });
    child.stderr.on('data', chunk => { err += chunk.toString(); });
    child.on('exit', code => {
      if (code !== 0) reject(new Error(`worker exited ${code}: ${err}`));
      else resolve(JSON.parse(out.trim()));
    });
  });

  const results = await Promise.all(Array.from({ length: 6 }, () => runWorker()));
  const uniqueNotebooks = new Set(results.map(r => r.notebookId));
  const uniqueDocs = new Set(results.map(r => r.docId));
  assert.equal(uniqueNotebooks.size, 1, 'all concurrent workers must see the exact same default notebook UUID');
  assert.equal(uniqueDocs.size, 1, 'all concurrent workers must see the exact same assigned document UUID');
  assert.ok(contracts.is_uuid([...uniqueNotebooks][0]));
  assert.ok(contracts.is_uuid([...uniqueDocs][0]));

  const verify = schema.open_workspace_db(file);
  try {
    assert.equal(schema.get_workspace_schema_version(verify), 2);
    assert.equal(Number(verify.prepare('SELECT COUNT(*) AS n FROM notebooks WHERE owner = ? AND is_default = 1').get(owner).n), 1);
    assert.equal(schema.inspect_workspace_integrity(verify).ok, true);
  } finally {
    verify.close();
  }
});

test('legacy chat client compatibility and FK cascade on legacy delete_chat', () => {
  const token = sessionStoreMod.session_store().create();
  assert.ok(token);
  const owner = sqlite.owner_key(token);

  // Migrate the default storage/chats.sqlite used by legacy next/chat.ts.
  const wsDb = schema.open_workspace_db();
  const chatId = randomUUID();
  const docId = randomUUID();
  const srcId = randomUUID();
  try {
    const nb = wdb.ensure_default_notebook(wsDb, owner, 1000);
    wsDb.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatId, owner, 'Legacy compatible', 1000);
    wsDb.prepare('INSERT INTO messages (chat, role, content, at) VALUES (?, ?, ?, ?)').run(chatId, 'user', 'Hello', 1001);
    wsDb.prepare('INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)').run(chatId, 'doc.txt', 'Body', docId);
    wsDb.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, created, updated)
       VALUES (?, ?, 'doc.txt', 'text/plain', 'legacy-chat', 'ready', NULL, 0, 1000, 1000)`
    ).run(srcId, owner);
    wdb.with_workspace_tx(wsDb, tx => {
      wdb.link_chat_to_notebook_in_tx(tx, owner, nb.id, chatId);
      wdb.link_source_to_notebook_in_tx(tx, owner, nb.id, srcId, { now: 1000 });
      wdb.attach_source_to_chat_in_tx(tx, owner, chatId, srcId, 1000);
    });
  } finally {
    wsDb.close();
  }

  // Legacy readers work transparently on migrated DB.
  const listed = chatMod.list_chats(token);
  assert.ok(listed.some(c => c.id === chatId && c.title === 'Legacy compatible'));
  const fetched = chatMod.get_chat(token, chatId);
  assert.ok(fetched);
  assert.equal(fetched.messages.length, 1);
  assert.equal(fetched.documents.length, 1);
  assert.equal(fetched.documents[0].id, docId);

  // Legacy delete_chat succeeds and cascades workspace join rows (because open_db enforces foreign_keys=ON).
  assert.equal(chatMod.delete_chat(token, chatId), 'ok');

  const verify = schema.open_workspace_db();
  try {
    assert.equal(Number(verify.prepare('SELECT COUNT(*) AS n FROM notebook_chats WHERE chat_id = ?').get(chatId).n), 0);
    assert.equal(Number(verify.prepare('SELECT COUNT(*) AS n FROM chat_sources WHERE chat_id = ?').get(chatId).n), 0);
    // Source in library_sources is NOT deleted by chat deletion.
    assert.ok(wdb.get_owned_source(verify, owner, srcId));
  } finally {
    verify.close();
  }
});

test('quota enforcement prevents source, embedding, and file storage quota bypass', () => {
  const prevSource = process.env.PAGELM_SOURCE_BYTES_PER_SESSION;
  const prevEmb = process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION;
  const prevFilesCount = process.env.PAGELM_FILES_PER_KIND;
  const prevFilesBytes = process.env.PAGELM_FILE_BYTES_PER_KIND;

  const file = tempDbPath('quotas');
  const notesFile = tempDbPath('quotas-notes');
  const owner = sqlite.owner_key('token-quota');

  try {
    process.env.PAGELM_SOURCE_BYTES_PER_SESSION = '100';
    process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION = '32';
    process.env.PAGELM_FILES_PER_KIND = '2';
    process.env.PAGELM_FILE_BYTES_PER_KIND = '20';

    const db = schema.open_workspace_db(file);
    try {
      const src1 = randomUUID();
      const srcDeleted = randomUUID();
      const chatId = randomUUID();
      const docId = randomUUID();
      const chunkId = randomUUID();
      const blob60 = new Uint8Array(60);

      db.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatId, owner, 'Quota chat', 1);
      // Legacy compatibility document duplication (500 bytes) must NOT count toward logical source quota.
      db.prepare('INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)').run(chatId, 'a.txt', 'x'.repeat(500), docId);

      db.prepare(
        `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, created, updated)
         VALUES (?, ?, 'a.pdf', 'application/pdf', 'upload', 'ready', ?, 60, 1, 1)`
      ).run(src1, owner, blob60);
      db.prepare(
        'INSERT INTO source_segments (owner, source_id, segment, page, label, text) VALUES (?, ?, 1, 1, NULL, ?)'
      ).run(owner, src1, '0123456789'); // 10 UTF-8 bytes -> total 70 bytes
      // Deleted source should not count toward quota.
      db.prepare(
        `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, created, updated)
         VALUES (?, ?, 'gone.pdf', 'application/pdf', 'upload', 'deleted', NULL, 0, 1, 1)`
      ).run(srcDeleted, owner);

      assert.equal(wdb.owner_source_usage_bytes(db, owner), 70);

      wdb.with_workspace_tx(db, tx => {
        wdb.assert_owner_source_quota_in_tx(tx, owner, 30); // 70 + 30 = 100 <= 100 OK
        assert.throws(
          () => wdb.assert_owner_source_quota_in_tx(tx, owner, 31),
          err => err instanceof contracts.WorkspaceError && err.status === 413 && err.code === 'quota_exceeded'
        );
      });

      // Embedding quota counts both source_vectors and legacy embeddings.
      db.prepare('INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char) VALUES (?, ?, ?, 1, 0, 0, 10)').run(
        chunkId, owner, src1
      );
      db.prepare('INSERT INTO source_vectors (chunk_id, fingerprint, vector) VALUES (?, ?, ?)').run(chunkId, 'fp', new Uint8Array(16));
      db.prepare('INSERT INTO embeddings (document, fingerprint, chunk, vector) VALUES (?, ?, ?, ?)').run(docId, 'fp', 0, new Uint8Array(12));
      assert.equal(wdb.owner_embedding_usage_bytes(db, owner), 28);

      wdb.with_workspace_tx(db, tx => {
        wdb.assert_owner_embedding_quota_in_tx(tx, owner, 4); // 28 + 4 = 32 OK
        assert.throws(
          () => wdb.assert_owner_embedding_quota_in_tx(tx, owner, 5),
          err => err instanceof contracts.WorkspaceError && err.status === 413 && err.code === 'quota_exceeded'
        );
      });
    } finally {
      db.close();
    }

    // File quota inside attached transaction (save_file_in_tx).
    const initNotes = ndb => {
      ndb.exec('CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, owner TEXT NOT NULL, pdf BLOB NOT NULL, created INTEGER NOT NULL)');
    };
    wdb.with_workspace_attached_tx(
      { mainOverridePath: file, payload: { key: 'smartnotes', initialize: initNotes, overridePath: notesFile } },
      (tx, schemas) => {
        assert.equal(sqlite.save_file_in_tx(tx, 'notes', owner, randomUUID(), new Uint8Array(10), { schema: schemas.payload }), true);
        // Exceeding bytes limit (10 + 11 > 20) returns false.
        assert.equal(sqlite.save_file_in_tx(tx, 'notes', owner, randomUUID(), new Uint8Array(11), { schema: schemas.payload }), false);
        assert.equal(sqlite.save_file_in_tx(tx, 'notes', owner, randomUUID(), new Uint8Array(10), { schema: schemas.payload }), true);
        // Exceeding count limit (2 >= 2) returns false.
        assert.equal(sqlite.save_file_in_tx(tx, 'notes', owner, randomUUID(), new Uint8Array(1), { schema: schemas.payload }), false);
      }
    );
  } finally {
    if (prevSource === undefined) delete process.env.PAGELM_SOURCE_BYTES_PER_SESSION; else process.env.PAGELM_SOURCE_BYTES_PER_SESSION = prevSource;
    if (prevEmb === undefined) delete process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION; else process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION = prevEmb;
    if (prevFilesCount === undefined) delete process.env.PAGELM_FILES_PER_KIND; else process.env.PAGELM_FILES_PER_KIND = prevFilesCount;
    if (prevFilesBytes === undefined) delete process.env.PAGELM_FILE_BYTES_PER_KIND; else process.env.PAGELM_FILE_BYTES_PER_KIND = prevFilesBytes;
  }
});

test('workspace contracts enforce bounds, HTML injection checks, scope limits, config allowlists, and keyset cursors', () => {
  // Title / subject / description bounds and HTML rejection.
  assert.ok(contracts.create_notebook_input_schema.safeParse({ title: 'Calculus II', subject: 'Math (0 < x < 1)' }).success);
  assert.ok(contracts.create_notebook_input_schema.safeParse({ title: 'Algebra', subject: 'a < b && b > c' }).success);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: 'a'.repeat(121), subject: 'Math' }).success, false);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: 'Math', subject: 's'.repeat(81) }).success, false);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: '<script>alert(1)</script>', subject: 'Math' }).success, false);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: '<img src=x onerror=alert(1)>', subject: 'Math' }).success, false);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: '<b>bold</b>', subject: 'Math' }).success, false);
  assert.equal(contracts.create_notebook_input_schema.safeParse({ title: 'hi\u0000there', subject: 'Math' }).success, false);
  assert.equal(contracts.patch_notebook_input_schema.safeParse({}).success, false);

  // GenerationScope: max 8, unique, ordered.
  const ids8 = Array.from({ length: 8 }, () => randomUUID());
  const parsedScope = contracts.generation_scope_schema.parse({ notebookId: randomUUID(), sourceIds: ids8 });
  assert.deepEqual(parsedScope.sourceIds, ids8);
  assert.equal(contracts.generation_scope_schema.safeParse({ sourceIds: [...ids8, randomUUID()] }).success, false);
  assert.equal(contracts.generation_scope_schema.safeParse({ sourceIds: [ids8[0], ids8[0]] }).success, false);

  // StoredCitation must NOT allow excerpt/available; Citation requires excerpt=null when available=false.
  const baseCit = {
    id: 'E01',
    sourceId: randomUUID(),
    sourceRevision: 1,
    chunkId: randomUUID(),
    filename: 'ch1.pdf',
    target: 'section:0.block:2',
    anchor: { kind: 'page', page: 2, label: 'p. 2' },
  };
  assert.ok(contracts.stored_citation_schema.safeParse(baseCit).success);
  assert.equal(contracts.stored_citation_schema.safeParse({ ...baseCit, excerpt: 'leaked' }).success, false);
  assert.ok(contracts.citation_schema.safeParse({ ...baseCit, excerpt: 'Verified excerpt', available: true }).success);
  assert.ok(contracts.citation_schema.safeParse({ ...baseCit, excerpt: null, available: false }).success);
  assert.equal(contracts.citation_schema.safeParse({ ...baseCit, excerpt: 'Should be null', available: false }).success, false);
  assert.equal(contracts.evidence_anchor_schema.safeParse({ kind: 'text', segment: 1, start: 10, end: 10 }).success, false);

  // ArtifactConfigV1: allowlists and secret/path rejection.
  const validConfig = contracts.validate_artifact_config_for_kind('smartnotes', {
    version: 1,
    topic: 'Thermodynamics',
    provider: 'openai',
    model: 'gpt-5',
    settings: { length: 'medium', detail: 'deep', style: 'editorial' },
  });
  assert.equal(validConfig.settings.style, 'editorial');
  // Base schema itself rejects camelCase/snake_case secret/path keys even before per-kind allowlist.
  assert.equal(contracts.artifact_config_v1_schema.safeParse({ version: 1, settings: { apiKey: 'sk-secret' } }).success, false);
  assert.equal(contracts.artifact_config_v1_schema.safeParse({ version: 1, settings: { filePath: 'foo' } }).success, false);
  assert.equal(contracts.artifact_config_v1_schema.safeParse({ version: 1, settings: { rawPrompt: 'hi' } }).success, false);
  assert.throws(
    () => contracts.validate_artifact_config_for_kind('smartnotes', {
      version: 1,
      settings: { apiKey: 'sk-secret' },
    })
  );
  assert.throws(
    () => contracts.validate_artifact_config_for_kind('smartnotes', {
      version: 1,
      settings: { style: '/etc/passwd' },
    })
  );
  const sanitized = contracts.sanitize_artifact_config('podcast', {
    version: 1,
    topic: 'Cell Biology',
    settings: { style: 'explainer', apiKey: 'sk-nope', filePath: '/tmp/secret', unknownKey: 'drop', length: 'short' },
  });
  assert.deepEqual(sanitized.settings, { style: 'explainer', length: 'short' });

  // Opaque (updated, id) list cursors & keyset pagination with tied timestamps.
  const idA = '00000000-0000-4000-8000-000000000001';
  const idB = '00000000-0000-4000-8000-000000000002';
  const idC = '00000000-0000-4000-8000-000000000003';
  const encoded = contracts.encode_list_cursor({ updated: 5000, id: idA });
  assert.deepEqual(contracts.decode_list_cursor(encoded), { updated: 5000, id: idA });
  assert.equal(contracts.decode_list_cursor('not-valid-cursor!!!'), false);
  assert.equal(contracts.decode_list_cursor(''), null);

  assert.deepEqual(contracts.parse_list_query({}), { cursor: null, limit: 50 });
  assert.deepEqual(contracts.parse_list_query({ limit: '100', cursor: encoded }), { cursor: { updated: 5000, id: idA }, limit: 100 });
  assert.throws(() => contracts.parse_list_query({ limit: '0' }), err => err instanceof contracts.WorkspaceError && err.status === 400);
  assert.throws(() => contracts.parse_list_query({ limit: '101' }), err => err instanceof contracts.WorkspaceError && err.status === 400);
  assert.throws(() => contracts.parse_list_query({ cursor: 'bad!' }), err => err instanceof contracts.WorkspaceError && err.status === 400);

  // Verify cursor_where_desc_asc against real SQLite rows with tied timestamps.
  const pageFile = tempDbPath('pagination');
  const pdb = schema.open_workspace_db(pageFile);
  const pOwner = sqlite.owner_key('token-page');
  try {
    pdb.prepare('INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 0, 1, 5000, NULL)').run(idA, pOwner, 'A', 'S');
    pdb.prepare('INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 0, 1, 5000, NULL)').run(idB, pOwner, 'B', 'S');
    pdb.prepare('INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived) VALUES (?, ?, ?, ?, 0, 1, 4000, NULL)').run(idC, pOwner, 'C', 'S');

    const queryPage = (cursor, limit) => {
      const pred = wdb.cursor_where_desc_asc(cursor, 'updated', 'id');
      const rows = pdb.prepare(
        `SELECT id, title, subject, is_default, created, updated, archived
         FROM notebooks WHERE owner = ? ${pred.sql}
         ORDER BY updated DESC, id ASC LIMIT ?`
      ).all(pOwner, ...pred.params, limit + 1).map(wdb.map_notebook_row);
      return wdb.slice_cursor_page(rows, limit);
    };

    const p1 = queryPage(null, 1);
    assert.deepEqual(p1.items.map(i => i.id), [idA]);
    assert.ok(p1.nextCursor);
    const p2 = queryPage(contracts.decode_list_cursor(p1.nextCursor), 1);
    assert.deepEqual(p2.items.map(i => i.id), [idB]);
    assert.ok(p2.nextCursor);
    const p3 = queryPage(contracts.decode_list_cursor(p2.nextCursor), 1);
    assert.deepEqual(p3.items.map(i => i.id), [idC]);
    assert.equal(p3.nextCursor, null);
  } finally {
    pdb.close();
  }

  // If-Match revision header parsing.
  assert.equal(contracts.parse_if_match_revision('"4"'), 4);
  assert.equal(contracts.parse_if_match_revision('W/"12"'), 12);
  assert.equal(contracts.parse_if_match_revision('7'), 7);
  assert.equal(contracts.parse_if_match_revision('"0"'), null);
  assert.equal(contracts.parse_if_match_revision('invalid'), null);
});
