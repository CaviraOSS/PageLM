import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  assert_sqlite_identifier,
  embedding_limit,
  ensure_db_file,
  is_sqlite_full_error,
  open_db,
  owner_key,
  source_limit,
  verify_foreign_keys_on,
  verify_journal_modes,
} from '../db/sqlite.ts';
import { open_workspace_db } from '../db/workspace-schema.ts';
import {
  encode_list_cursor,
  is_uuid,
  WORKSPACE_LIMITS,
  WorkspaceError,
  type ArtifactKind,
  type ListCursor,
  type Notebook,
  type NotebookSource,
  type Source,
  type SourceOrigin,
  type SourceState,
  type UUID,
} from './contracts.ts';

export const WORKSPACE_PAYLOAD_DBS = Object.freeze({
  smartnotes: 'smartnotes.sqlite',
  podcasts: 'podcasts.sqlite',
  reports: 'reports.sqlite',
  videos: 'videos.sqlite',
  flashcards: 'flashcards.sqlite',
  examlab: 'examlab.sqlite',
  planner: 'planner.sqlite',
  jobs: 'jobs.sqlite',
});

export type WorkspacePayloadDbKey = keyof typeof WORKSPACE_PAYLOAD_DBS;

export type WorkspaceAttachedSchemas = {
  main: 'main';
  payload?: string;
  learning?: string;
};

export type WorkspaceAttachedTxOptions = {
  payload?: {
    key: WorkspacePayloadDbKey;
    alias?: string;
    initialize?: (db: DatabaseSync) => void;
    overridePath?: string;
  };
  learning?: {
    alias?: string;
    initialize?: (db: DatabaseSync) => void;
    overridePath?: string;
  };
  mainOverridePath?: string;
  beforeCommit?: (db: DatabaseSync) => void;
};

export type OwnedChatRow = {
  id: string;
  title: string;
  at: number;
  notebookId: string | null;
};

export type OwnedArtifactRow = {
  id: UUID;
  owner: string;
  notebookId: UUID;
  kind: ArtifactKind;
  payloadId: string;
  title: string;
  description: string;
  legacy: boolean;
  configJson: string;
  payloadJson: string | null;
  citationsJson: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

export type BaselineBackfillResult = {
  defaultNotebook: Notebook;
  assignedDocumentIds: number;
  linkedChats: number;
  remainingDocuments: number;
  remainingChats: number;
};

const is_thenable = (value: unknown): boolean =>
  (typeof value === 'object' || typeof value === 'function') &&
  value !== null &&
  typeof (value as { then?: unknown }).then === 'function';

const assert_sync_result = <T>(result: T): T => {
  if (is_thenable(result)) {
    throw new Error('workspace transactions must be synchronous; do not await inside a transaction');
  }
  return result;
};

export const assert_owner = (owner: string): string => {
  if (typeof owner !== 'string' || !owner.trim() || owner !== owner.trim()) {
    throw new WorkspaceError('unauthorized', 'invalid session owner');
  }
  return owner;
};

export const owner_from_token = (token: string): string => {
  if (typeof token !== 'string' || !token) {
    throw new WorkspaceError('unauthorized', 'missing session token');
  }
  return owner_key(token);
};

export const with_workspace_db = <T>(
  fn: (db: DatabaseSync) => T,
  overridePath?: string
): T => {
  const db = open_workspace_db(overridePath);
  try {
    return assert_sync_result(fn(db));
  } finally {
    db.close();
  }
};

export const with_workspace_tx = <T>(
  db: DatabaseSync,
  fn: (tx: DatabaseSync) => T,
  options: { beforeCommit?: (tx: DatabaseSync) => void } = {}
): T => {
  if (db.isTransaction) {
    throw new Error('nested BEGIN IMMEDIATE transaction is not allowed; use transaction-bound helpers');
  }
  verify_foreign_keys_on(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = assert_sync_result(fn(db));
    options.beforeCommit?.(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    if (is_sqlite_full_error(err)) {
      throw new WorkspaceError('quota_exceeded', 'storage full');
    }
    throw err;
  }
};

export const with_workspace_savepoint = <T>(
  db: DatabaseSync,
  name: string,
  fn: (tx: DatabaseSync) => T
): T => {
  if (!db.isTransaction) {
    throw new Error('with_workspace_savepoint requires an active transaction');
  }
  const sp = assert_sqlite_identifier(name, 'savepoint');
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const result = assert_sync_result(fn(db));
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (err) {
    db.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    throw err;
  }
};

const validate_attach_alias = (alias: string, forbidden: Set<string>): string => {
  const checked = assert_sqlite_identifier(alias, 'attach alias');
  if (forbidden.has(checked.toLowerCase())) {
    throw new Error(`invalid or duplicate attach alias: ${checked}`);
  }
  forbidden.add(checked.toLowerCase());
  return checked;
};

export const with_workspace_attached_tx = <T>(
  options: WorkspaceAttachedTxOptions,
  fn: (tx: DatabaseSync, schemas: WorkspaceAttachedSchemas) => T
): T => {
  const forbiddenAliases = new Set(['main', 'temp']);
  let payloadAlias: string | undefined;
  let payloadFile: string | undefined;
  let learningAlias: string | undefined;
  let learningFile: string | undefined;

  if (options.payload) {
    if (!Object.prototype.hasOwnProperty.call(WORKSPACE_PAYLOAD_DBS, options.payload.key)) {
      throw new Error(`payload database "${String(options.payload.key)}" is not allowlisted`);
    }
    payloadAlias = validate_attach_alias(options.payload.alias ?? 'payload', forbiddenAliases);
    const filename = WORKSPACE_PAYLOAD_DBS[options.payload.key];
    const initDb = open_db(filename, options.payload.overridePath);
    try {
      options.payload.initialize?.(initDb);
    } finally {
      initDb.close();
    }
    payloadFile = ensure_db_file(filename, options.payload.overridePath);
  }

  if (options.learning) {
    learningAlias = validate_attach_alias(options.learning.alias ?? 'learning_store', forbiddenAliases);
    const initDb = open_db('learning.sqlite', options.learning.overridePath);
    try {
      options.learning.initialize?.(initDb);
    } finally {
      initDb.close();
    }
    learningFile = ensure_db_file('learning.sqlite', options.learning.overridePath);
  }

  const db = open_workspace_db(options.mainOverridePath);
  try {
    const schemas: string[] = ['main'];
    if (payloadAlias && payloadFile) {
      db.prepare(`ATTACH DATABASE ? AS ${payloadAlias}`).run(payloadFile);
      schemas.push(payloadAlias);
    }
    if (learningAlias && learningFile) {
      db.prepare(`ATTACH DATABASE ? AS ${learningAlias}`).run(learningFile);
      schemas.push(learningAlias);
    }
    for (const schema of schemas) {
      db.exec(`PRAGMA ${schema}.synchronous = FULL`);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      verify_journal_modes(db, schemas);
      const result = assert_sync_result(
        fn(db, { main: 'main', payload: payloadAlias, learning: learningAlias })
      );
      options.beforeCommit?.(db);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      if (is_sqlite_full_error(err)) {
        throw new WorkspaceError('quota_exceeded', 'storage full');
      }
      throw err;
    }
  } finally {
    db.close();
  }
};

export const map_notebook_row = (row: Record<string, unknown>): Notebook => ({
  id: String(row.id),
  title: String(row.title),
  subject: String(row.subject),
  isDefault: Number(row.is_default) === 1,
  createdAt: Number(row.created),
  updatedAt: Number(row.updated),
  archivedAt: row.archived === null || row.archived === undefined ? null : Number(row.archived),
});

export const map_source_row = (row: Record<string, unknown>): Source => ({
  id: String(row.id),
  filename: String(row.filename),
  mime: row.mime === null || row.mime === undefined ? null : String(row.mime),
  state: String(row.state) as SourceState,
  origin: String(row.origin) as SourceOrigin,
  revision: Number(row.revision),
  pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
  hasOriginal: Number(row.has_original ?? (Number(row.bytes ?? 0) > 0 ? 1 : 0)) === 1,
});

export const map_notebook_source_row = (row: Record<string, unknown>): NotebookSource => ({
  ...map_source_row(row),
  instructions: String(row.instructions ?? ''),
  instructionsRev: Number(row.instructions_rev ?? 1),
});

const select_default_notebook = (db: DatabaseSync, owner: string): Notebook | null => {
  const row = db.prepare(
    'SELECT id, title, subject, is_default, created, updated, archived FROM notebooks WHERE owner = ? AND is_default = 1'
  ).get(owner);
  return row ? map_notebook_row(row) : null;
};

export const ensure_default_notebook_in_tx = (
  db: DatabaseSync,
  owner: string,
  now = Date.now()
): Notebook => {
  if (!db.isTransaction) {
    throw new Error('ensure_default_notebook_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  const existing = select_default_notebook(db, safeOwner);
  if (existing) return existing;

  db.prepare(
    `INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived)
     VALUES (?, ?, ?, ?, 1, ?, ?, NULL)
     ON CONFLICT(owner) WHERE is_default = 1 DO NOTHING`
  ).run(
    randomUUID(),
    safeOwner,
    WORKSPACE_LIMITS.DEFAULT_NOTEBOOK_TITLE,
    WORKSPACE_LIMITS.DEFAULT_NOTEBOOK_SUBJECT,
    now,
    now
  );

  const created = select_default_notebook(db, safeOwner);
  if (!created) throw new Error('failed to initialize default notebook');
  return created;
};

export const ensure_default_notebook = (
  db: DatabaseSync,
  owner: string,
  now = Date.now()
): Notebook => {
  const safeOwner = assert_owner(owner);
  const existing = select_default_notebook(db, safeOwner);
  if (existing) return existing;
  return with_workspace_tx(db, tx => ensure_default_notebook_in_tx(tx, safeOwner, now));
};

export const backfill_owner_chat_baseline_in_tx = (
  db: DatabaseSync,
  owner: string,
  options: { batchSize?: number; now?: number } = {}
): BaselineBackfillResult => {
  if (!db.isTransaction) {
    throw new Error('backfill_owner_chat_baseline_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  const rawBatch = options.batchSize ?? 200;
  const batchSize = Math.max(1, Math.min(200, Math.floor(rawBatch)));
  const now = options.now ?? Date.now();

  const defaultNotebook = ensure_default_notebook_in_tx(db, safeOwner, now);

  const missingDocRows = db.prepare(
    `SELECT d.rowid AS rowid, d.chat AS chat
     FROM documents d
     JOIN chats c ON c.id = d.chat
     WHERE c.owner = ? AND d.id IS NULL
     ORDER BY d.rowid ASC
     LIMIT ?`
  ).all(safeOwner, batchSize);

  const assignDocId = db.prepare('UPDATE documents SET id = ? WHERE rowid = ? AND chat = ? AND id IS NULL');
  let assignedDocumentIds = 0;
  for (const row of missingDocRows) {
    const res = assignDocId.run(randomUUID(), Number(row.rowid), String(row.chat));
    assignedDocumentIds += Number(res.changes);
  }

  const unlinkedChats = db.prepare(
    `SELECT c.id AS id
     FROM chats c
     LEFT JOIN notebook_chats nc ON nc.owner = c.owner AND nc.chat_id = c.id
     WHERE c.owner = ? AND nc.chat_id IS NULL
     ORDER BY c.at ASC, c.id ASC
     LIMIT ?`
  ).all(safeOwner, batchSize);

  const insertLink = db.prepare(
    `INSERT INTO notebook_chats (owner, notebook_id, chat_id)
     VALUES (?, ?, ?)
     ON CONFLICT(owner, chat_id) DO NOTHING`
  );
  let linkedChats = 0;
  for (const row of unlinkedChats) {
    const res = insertLink.run(safeOwner, defaultNotebook.id, String(row.id));
    linkedChats += Number(res.changes);
  }

  const remainingDocuments = Number(
    db.prepare(
      `SELECT COUNT(*) AS n
       FROM documents d
       JOIN chats c ON c.id = d.chat
       WHERE c.owner = ? AND d.id IS NULL`
    ).get(safeOwner)?.n ?? 0
  );
  const remainingChats = Number(
    db.prepare(
      `SELECT COUNT(*) AS n
       FROM chats c
       LEFT JOIN notebook_chats nc ON nc.owner = c.owner AND nc.chat_id = c.id
       WHERE c.owner = ? AND nc.chat_id IS NULL`
    ).get(safeOwner)?.n ?? 0
  );

  return {
    defaultNotebook,
    assignedDocumentIds,
    linkedChats,
    remainingDocuments,
    remainingChats,
  };
};

export const backfill_owner_chat_baseline = (
  db: DatabaseSync,
  owner: string,
  options?: { batchSize?: number; now?: number }
): BaselineBackfillResult =>
  with_workspace_tx(db, tx => backfill_owner_chat_baseline_in_tx(tx, owner, options));

export const get_owned_notebook = (
  db: DatabaseSync,
  owner: string,
  notebookId: string
): Notebook | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(notebookId)) return null;
  const row = db.prepare(
    'SELECT id, title, subject, is_default, created, updated, archived FROM notebooks WHERE owner = ? AND id = ?'
  ).get(safeOwner, notebookId);
  return row ? map_notebook_row(row) : null;
};

export const require_owned_notebook = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  options: { requireActive?: boolean } = {}
): Notebook => {
  const notebook = get_owned_notebook(db, owner, notebookId);
  if (!notebook) {
    throw new WorkspaceError('not_found', 'notebook not found');
  }
  if (options.requireActive && notebook.archivedAt !== null) {
    throw new WorkspaceError('notebook_archived', 'notebook is archived and read-only');
  }
  return notebook;
};

export const get_owned_chat = (
  db: DatabaseSync,
  owner: string,
  chatId: string
): OwnedChatRow | null => {
  const safeOwner = assert_owner(owner);
  if (!chatId || typeof chatId !== 'string') return null;
  const row = db.prepare(
    `SELECT c.id AS id, c.title AS title, c.at AS at, nc.notebook_id AS notebook_id
     FROM chats c
     LEFT JOIN notebook_chats nc ON nc.owner = c.owner AND nc.chat_id = c.id
     WHERE c.owner = ? AND c.id = ?`
  ).get(safeOwner, chatId);
  if (!row) return null;
  return {
    id: String(row.id),
    title: String(row.title),
    at: Number(row.at),
    notebookId: row.notebook_id === null || row.notebook_id === undefined ? null : String(row.notebook_id),
  };
};

export const require_owned_chat = (
  db: DatabaseSync,
  owner: string,
  chatId: string
): OwnedChatRow => {
  const chat = get_owned_chat(db, owner, chatId);
  if (!chat) {
    throw new WorkspaceError('not_found', 'chat not found');
  }
  return chat;
};

export const get_owned_source = (
  db: DatabaseSync,
  owner: string,
  sourceId: string,
  options: { includeDeleted?: boolean } = {}
): Source | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;
  const row = db.prepare(
    `SELECT id, filename, mime, origin, state, bytes, page_count, revision,
            CASE WHEN original IS NOT NULL THEN 1 ELSE 0 END AS has_original
     FROM library_sources
     WHERE owner = ? AND id = ? ${options.includeDeleted ? '' : "AND state <> 'deleted'"}`
  ).get(safeOwner, sourceId);
  return row ? map_source_row(row) : null;
};

export const require_owned_source = (
  db: DatabaseSync,
  owner: string,
  sourceId: string,
  options: { requireReady?: boolean; includeDeleted?: boolean } = {}
): Source => {
  const source = get_owned_source(db, owner, sourceId, { includeDeleted: options.includeDeleted });
  if (!source) {
    throw new WorkspaceError('not_found', 'source not found');
  }
  if (options.requireReady && source.state !== 'ready') {
    throw new WorkspaceError('not_found', 'source is not ready');
  }
  return source;
};

export const get_owned_notebook_source = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  sourceId: string
): NotebookSource | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(notebookId) || !is_uuid(sourceId)) return null;
  const row = db.prepare(
    `SELECT s.id AS id, s.filename AS filename, s.mime AS mime, s.origin AS origin,
            s.state AS state, s.bytes AS bytes, s.page_count AS page_count, s.revision AS revision,
            CASE WHEN s.original IS NOT NULL THEN 1 ELSE 0 END AS has_original,
            ns.instructions AS instructions, ns.instructions_rev AS instructions_rev
     FROM notebook_sources ns
     JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
     WHERE ns.owner = ? AND ns.notebook_id = ? AND ns.source_id = ? AND s.state <> 'deleted'`
  ).get(safeOwner, notebookId, sourceId);
  return row ? map_notebook_source_row(row) : null;
};

export const get_owned_artifact_row = (
  db: DatabaseSync,
  owner: string,
  artifactId: string,
  options: { includeDeleted?: boolean } = {}
): OwnedArtifactRow | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(artifactId)) return null;
  const row = db.prepare(
    `SELECT id, owner, notebook_id, kind, payload_id, title, description, legacy,
            config_json, payload_json, citations_json, revision, created, updated, deleted
     FROM artifacts
     WHERE owner = ? AND id = ? ${options.includeDeleted ? '' : 'AND deleted IS NULL'}`
  ).get(safeOwner, artifactId);
  if (!row) return null;
  return {
    id: String(row.id),
    owner: String(row.owner),
    notebookId: String(row.notebook_id),
    kind: String(row.kind) as ArtifactKind,
    payloadId: String(row.payload_id),
    title: String(row.title),
    description: String(row.description),
    legacy: Number(row.legacy) === 1,
    configJson: String(row.config_json),
    payloadJson: row.payload_json === null || row.payload_json === undefined ? null : String(row.payload_json),
    citationsJson: String(row.citations_json),
    revision: Number(row.revision),
    createdAt: Number(row.created),
    updatedAt: Number(row.updated),
    deletedAt: row.deleted === null || row.deleted === undefined ? null : Number(row.deleted),
  };
};

export const resolve_scoped_sources = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  sourceIds: readonly UUID[]
): NotebookSource[] => {
  const safeOwner = assert_owner(owner);
  require_owned_notebook(db, safeOwner, notebookId);
  if (sourceIds.length > WORKSPACE_LIMITS.SCOPE_MAX_SOURCES) {
    throw new WorkspaceError('bad_request', `at most ${WORKSPACE_LIMITS.SCOPE_MAX_SOURCES} sources may be selected`);
  }
  const unique = new Set<string>();
  for (const id of sourceIds) {
    if (!is_uuid(id)) throw new WorkspaceError('bad_request', 'invalid source id');
    if (unique.has(id)) throw new WorkspaceError('bad_request', 'duplicate source id');
    unique.add(id);
  }
  if (sourceIds.length === 0) return [];

  const placeholders = sourceIds.map(() => '?').join(', ');
  const rows = db.prepare(
    `SELECT s.id AS id, s.filename AS filename, s.mime AS mime, s.origin AS origin,
            s.state AS state, s.bytes AS bytes, s.page_count AS page_count, s.revision AS revision,
            CASE WHEN s.original IS NOT NULL THEN 1 ELSE 0 END AS has_original,
            ns.instructions AS instructions, ns.instructions_rev AS instructions_rev
     FROM notebook_sources ns
     JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
     WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state = 'ready' AND ns.source_id IN (${placeholders})`
  ).all(safeOwner, notebookId, ...sourceIds);

  const byId = new Map<string, NotebookSource>();
  for (const row of rows) {
    const mapped = map_notebook_source_row(row);
    byId.set(mapped.id, mapped);
  }
  const ordered: NotebookSource[] = [];
  for (const id of sourceIds) {
    const found = byId.get(id);
    if (!found) {
      throw new WorkspaceError('not_found', 'one or more selected sources are unavailable in this notebook');
    }
    ordered.push(found);
  }
  return ordered;
};

export const are_sources_linked_to_notebook = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  sourceIds: readonly UUID[]
): boolean => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(notebookId)) return false;
  const uniqueIds = [...new Set(sourceIds)];
  if (uniqueIds.length === 0) return true;
  if (uniqueIds.some(id => !is_uuid(id))) return false;
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const count = Number(
    db.prepare(
      `SELECT COUNT(*) AS n
       FROM notebook_sources ns
       JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
       WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state <> 'deleted' AND ns.source_id IN (${placeholders})`
    ).get(safeOwner, notebookId, ...uniqueIds)?.n ?? 0
  );
  return count === uniqueIds.length;
};

export const link_chat_to_notebook_in_tx = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  chatId: string
): void => {
  if (!db.isTransaction) {
    throw new Error('link_chat_to_notebook_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  require_owned_notebook(db, safeOwner, notebookId, { requireActive: true });
  require_owned_chat(db, safeOwner, chatId);
  db.prepare(
    `INSERT INTO notebook_chats (owner, notebook_id, chat_id)
     VALUES (?, ?, ?)
     ON CONFLICT(owner, chat_id) DO UPDATE SET notebook_id = excluded.notebook_id`
  ).run(safeOwner, notebookId, chatId);
};

export const move_chat_notebook_in_tx = (
  db: DatabaseSync,
  owner: string,
  chatId: string,
  targetNotebookId: string
): void => {
  if (!db.isTransaction) {
    throw new Error('move_chat_notebook_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  require_owned_chat(db, safeOwner, chatId);
  require_owned_notebook(db, safeOwner, targetNotebookId, { requireActive: true });

  const activeSourceRows = db.prepare(
    `SELECT cs.source_id AS source_id
     FROM chat_sources cs
     JOIN library_sources s ON s.owner = cs.owner AND s.id = cs.source_id
     WHERE cs.owner = ? AND cs.chat_id = ? AND s.state <> 'deleted'`
  ).all(safeOwner, chatId);

  const activeSourceIds = activeSourceRows.map(row => String(row.source_id));
  if (!are_sources_linked_to_notebook(db, safeOwner, targetNotebookId, activeSourceIds)) {
    throw new WorkspaceError(
      'conflict',
      'all active chat sources must be linked to the destination notebook before moving the chat'
    );
  }

  db.prepare(
    `INSERT INTO notebook_chats (owner, notebook_id, chat_id)
     VALUES (?, ?, ?)
     ON CONFLICT(owner, chat_id) DO UPDATE SET notebook_id = excluded.notebook_id`
  ).run(safeOwner, targetNotebookId, chatId);
};

export const link_source_to_notebook_in_tx = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  sourceId: string,
  options: { instructions?: string; now?: number } = {}
): NotebookSource => {
  if (!db.isTransaction) {
    throw new Error('link_source_to_notebook_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  require_owned_notebook(db, safeOwner, notebookId, { requireActive: true });
  require_owned_source(db, safeOwner, sourceId);
  const now = options.now ?? Date.now();
  const instructions = options.instructions ?? '';
  if (instructions.length > WORKSPACE_LIMITS.INSTRUCTIONS_MAX) {
    throw new WorkspaceError('bad_request', 'source instructions exceed maximum length');
  }

  const existing = db.prepare(
    'SELECT instructions, instructions_rev FROM notebook_sources WHERE owner = ? AND notebook_id = ? AND source_id = ?'
  ).get(safeOwner, notebookId, sourceId);

  if (!existing) {
    db.prepare(
      `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    ).run(safeOwner, notebookId, sourceId, instructions, now, now);
  } else if (options.instructions !== undefined && String(existing.instructions) !== instructions) {
    db.prepare(
      `UPDATE notebook_sources
       SET instructions = ?, instructions_rev = instructions_rev + 1, updated = ?
       WHERE owner = ? AND notebook_id = ? AND source_id = ?`
    ).run(instructions, now, safeOwner, notebookId, sourceId);
  }

  const linked = get_owned_notebook_source(db, safeOwner, notebookId, sourceId);
  if (!linked) throw new Error('failed to read linked notebook source');
  return linked;
};

export const attach_source_to_chat_in_tx = (
  db: DatabaseSync,
  owner: string,
  chatId: string,
  sourceId: string,
  now = Date.now()
): void => {
  if (!db.isTransaction) {
    throw new Error('attach_source_to_chat_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  const chat = require_owned_chat(db, safeOwner, chatId);
  require_owned_source(db, safeOwner, sourceId);
  if (chat.notebookId) {
    const linked = get_owned_notebook_source(db, safeOwner, chat.notebookId, sourceId);
    if (!linked) {
      throw new WorkspaceError('not_found', 'source is not linked to the chat notebook');
    }
  }
  db.prepare(
    `INSERT INTO chat_sources (owner, chat_id, source_id, attached)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner, chat_id, source_id) DO NOTHING`
  ).run(safeOwner, chatId, sourceId, now);
};

export const count_active_chats_using_source = (
  db: DatabaseSync,
  owner: string,
  notebookId: string,
  sourceId: string
): number => {
  const safeOwner = assert_owner(owner);
  return Number(
    db.prepare(
      `SELECT COUNT(*) AS n
       FROM chat_sources cs
       JOIN notebook_chats nc ON nc.owner = cs.owner AND nc.chat_id = cs.chat_id
       WHERE cs.owner = ? AND nc.notebook_id = ? AND cs.source_id = ?`
    ).get(safeOwner, notebookId, sourceId)?.n ?? 0
  );
};

export const owner_source_usage_bytes = (db: DatabaseSync, owner: string): number => {
  const safeOwner = assert_owner(owner);
  const originalBytes = Number(
    db.prepare(
      "SELECT COALESCE(SUM(bytes), 0) AS n FROM library_sources WHERE owner = ? AND state <> 'deleted'"
    ).get(safeOwner)?.n ?? 0
  );
  const textBytes = Number(
    db.prepare(
      `SELECT COALESCE(SUM(length(CAST(seg.text AS BLOB))), 0) AS n
       FROM source_segments seg
       JOIN library_sources s ON s.owner = seg.owner AND s.id = seg.source_id
       WHERE seg.owner = ? AND s.state <> 'deleted'`
    ).get(safeOwner)?.n ?? 0
  );
  return originalBytes + textBytes;
};

export const assert_owner_source_quota_in_tx = (
  db: DatabaseSync,
  owner: string,
  additionalBytes: number
): void => {
  if (!db.isTransaction) {
    throw new Error('assert_owner_source_quota_in_tx requires an active transaction');
  }
  if (!Number.isFinite(additionalBytes) || additionalBytes < 0) {
    throw new WorkspaceError('bad_request', 'invalid byte count');
  }
  if (owner_source_usage_bytes(db, owner) + additionalBytes > source_limit()) {
    throw new WorkspaceError('quota_exceeded', 'source storage full');
  }
};

export const owner_embedding_usage_bytes = (db: DatabaseSync, owner: string): number => {
  const safeOwner = assert_owner(owner);
  const workspaceBytes = Number(
    db.prepare(
      `SELECT COALESCE(SUM(length(v.vector)), 0) AS n
       FROM source_vectors v
       JOIN source_chunks c ON c.id = v.chunk_id
       WHERE c.owner = ?`
    ).get(safeOwner)?.n ?? 0
  );
  const legacyBytes = Number(
    db.prepare(
      `SELECT COALESCE(SUM(length(e.vector)), 0) AS n
       FROM chats c
       JOIN documents d ON d.chat = c.id
       JOIN embeddings e ON e.document = d.id
       WHERE c.owner = ?`
    ).get(safeOwner)?.n ?? 0
  );
  return workspaceBytes + legacyBytes;
};

export const assert_owner_embedding_quota_in_tx = (
  db: DatabaseSync,
  owner: string,
  additionalBytes: number
): void => {
  if (!db.isTransaction) {
    throw new Error('assert_owner_embedding_quota_in_tx requires an active transaction');
  }
  if (!Number.isFinite(additionalBytes) || additionalBytes < 0) {
    throw new WorkspaceError('bad_request', 'invalid byte count');
  }
  if (owner_embedding_usage_bytes(db, owner) + additionalBytes > embedding_limit()) {
    throw new WorkspaceError('quota_exceeded', 'embedding storage full');
  }
};

export const cursor_where_desc_asc = (
  cursor: ListCursor | null,
  updatedExpr = 'updated',
  idExpr = 'id'
): { sql: string; params: (number | string)[] } => {
  if (!cursor) return { sql: '', params: [] };
  const safeUpdated = updatedExpr.split('.').map(part => assert_sqlite_identifier(part, 'column')).join('.');
  const safeId = idExpr.split('.').map(part => assert_sqlite_identifier(part, 'column')).join('.');
  return {
    sql: `AND (${safeUpdated} < ? OR (${safeUpdated} = ? AND ${safeId} > ?))`,
    params: [cursor.updated, cursor.updated, cursor.id],
  };
};

export const slice_cursor_page = <T extends { updatedAt: number; id: UUID }>(
  rows: readonly T[],
  limit: number
): { items: T[]; nextCursor: string | null } => {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last
      ? encode_list_cursor({ updated: last.updatedAt, id: last.id })
      : null,
  };
};
