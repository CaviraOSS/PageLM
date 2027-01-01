import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hydrate_citations as evidence_hydrate_citations, parse_stored_citations_json, verify_stored_citations_before_commit_in_tx } from './evidence.ts';
import { mindmap_schema } from '../ai/mindmap.ts';
import { quiz_result_schema } from '../study/quiz.ts';
import { chat_artifact_schemas } from './chat-artifacts.ts';
import {
  WORKSPACE_PAYLOAD_DBS,
  are_sources_linked_to_notebook,
  cursor_where_desc_asc,
  ensure_default_notebook_in_tx,
  get_owned_artifact_row,
  get_owned_notebook,
  get_owned_notebook_source,
  require_owned_notebook,
  resolve_scoped_sources,
  with_workspace_attached_tx,
  with_workspace_db,
  with_workspace_tx,
  type OwnedArtifactRow,
  type WorkspacePayloadDbKey,
} from './db.ts';
import {
  ARTIFACT_KINDS,
  WORKSPACE_LIMITS,
  diagram_artifact_schema,
  WorkspaceError,
  encode_list_cursor,
  has_injected_html,
  is_uuid,
  parse_list_query,
  sanitize_artifact_config,
  stored_citations_list_schema,
  validate_artifact_config_for_kind,
  artifact_config_v1_schema,
  type Artifact,
  type ArtifactConfigV1,
  type ArtifactKind,
  type ArtifactProvenance,
  type ArtifactSourceRef,
  type Citation,
  type NotebookSource,
  type StoredCitation,
  type UUID,
} from './contracts.ts';

export const ARTIFACT_CONTENT_MAX_BYTES = 256 * 1024;
export const LEGACY_PROJECTION_BATCH = 200;

export type ArtifactSummary = Omit<Artifact, 'citations'> & { citationCount: number };
export type ArtifactDetail = Artifact & { payload: unknown; downloadUrl: string | null; notebookArchived?: true };
export type ArtifactListInput = { notebookId?: UUID | null; kind?: ArtifactKind | null; cursor?: string | null; limit?: number | string | null };
export type ArtifactListResult = { items: ArtifactSummary[]; nextCursor: string | null };
export type ArtifactScopeInput = { notebookId?: UUID; sourceIds?: readonly UUID[] };
export type ArtifactCreateInput = {
  kind: ArtifactKind;
  payloadId: UUID;
  title: string;
  description?: string;
  topic?: string;
  provider?: string;
  model?: string;
  settings?: Record<string, unknown>;
  parentArtifactId?: UUID;
  scope?: ArtifactScopeInput;
  citations?: readonly StoredCitation[];
  content?: unknown;
  cardIds?: readonly string[];
};
export type ArtifactPatchInput = { title?: string; description?: string; notebookId?: UUID; revision: number; content?: unknown };
export type ArtifactDeleteResult = { id: UUID; kind: ArtifactKind; removed: boolean; tombstoned: boolean };

export type PayloadAdapter = {
  payloadDb?: WorkspacePayloadDbKey;
  verifyPayload?: boolean;
  editable?: boolean;
  open?: () => DatabaseSync;
  initialize?: (db: DatabaseSync) => void;
  exists: (tx: DatabaseSync, schema: string, owner: string, payloadId: string) => boolean;
  remove: (tx: DatabaseSync, schema: string, owner: string, payloadId: string) => boolean;
  readContent?: (db: DatabaseSync, schema: string, row: OwnedArtifactRow) => unknown | null;
  writeContent?: (tx: DatabaseSync, schema: string, owner: string, payloadId: string, content: unknown) => boolean;
  validateContent?: (content: unknown) => unknown;
  downloadUrl?: (payloadId: string) => string;
};

const adapters = new Map<ArtifactKind, PayloadAdapter>();

export const register_payload_adapter = (kind: ArtifactKind, adapter: PayloadAdapter): void => {
  if (!ARTIFACT_KINDS.includes(kind)) throw new Error(`unknown artifact kind: ${String(kind)}`);
  if (adapter.payloadDb && !Object.prototype.hasOwnProperty.call(WORKSPACE_PAYLOAD_DBS, adapter.payloadDb)) {
    throw new Error(`payload database "${String(adapter.payloadDb)}" is not allowlisted`);
  }
  adapters.set(kind, adapter);
};

export const payload_adapter = (kind: ArtifactKind): PayloadAdapter | null => adapters.get(kind) ?? null;

const require_adapter = (kind: ArtifactKind): PayloadAdapter => {
  const adapter = adapters.get(kind);
  if (!adapter) throw new WorkspaceError('conflict', `no payload adapter is registered for ${kind}`);
  return adapter;
};

const parse_json = (text: string | null | undefined): unknown => {
  if (text === null || text === undefined || text === '') return null;
  try { return JSON.parse(text); } catch { return null; }
};

const bounded_json = (value: unknown): string => {
  let text: string | undefined;
  try { text = JSON.stringify(value); } catch { throw new WorkspaceError('bad_request', 'content is not serializable'); }
  if (text === undefined) throw new WorkspaceError('bad_request', 'content is not serializable');
  if (Buffer.byteLength(text, 'utf8') > ARTIFACT_CONTENT_MAX_BYTES) {
    throw new WorkspaceError('payload_too_large', 'artifact content is too large');
  }
  return text;
};

const clean_title = (raw: unknown, fallback: string): string => {
  const title = typeof raw === 'string' ? raw.trim() : '';
  if (!title) return fallback.slice(0, WORKSPACE_LIMITS.TITLE_MAX);
  if (title.length > WORKSPACE_LIMITS.TITLE_MAX || has_injected_html(title)) {
    throw new WorkspaceError('bad_request', 'artifact title is invalid');
  }
  return title;
};

const clean_description = (raw: unknown): string => {
  const description = typeof raw === 'string' ? raw.trim() : '';
  if (description.length > WORKSPACE_LIMITS.DESCRIPTION_MAX || has_injected_html(description)) {
    throw new WorkspaceError('bad_request', 'artifact description is invalid');
  }
  return description;
};

const LEGACY_LABEL: Record<ArtifactKind, string> = {
  smartnotes: 'SmartNotes', podcast: 'Podcast', mindmap: 'Mind map', flashcards: 'Flashcard',
  exam: 'Exam', quiz: 'Quiz', report: 'Report', video: 'Video',
  chart: 'Bar chart', table: 'Table',
};

export const fallback_title = (kind: ArtifactKind, created: number): string =>
  `${LEGACY_LABEL[kind]} · ${new Date(created).toISOString().slice(0, 10)}`.slice(0, WORKSPACE_LIMITS.TITLE_MAX);

export const parse_config = (text: string): ArtifactConfigV1 => {
  const parsed = artifact_config_v1_schema.safeParse(parse_json(text));
  return parsed.success ? parsed.data : { version: 1, settings: {} };
};

const validate_config = (kind: ArtifactKind, raw: unknown): ArtifactConfigV1 => {
  try { return validate_artifact_config_for_kind(kind, raw); }
  catch (err) {
    if (err instanceof WorkspaceError) throw err;
    throw new WorkspaceError('bad_request', `artifact settings are invalid for ${kind}`);
  }
};

export const hydrate_citations = (db: DatabaseSync, owner: string, citationsJson: string): Citation[] =>
  evidence_hydrate_citations(db, owner, parse_stored_citations_json(citationsJson));

const load_sources = (db: DatabaseSync, row: OwnedArtifactRow): ArtifactSourceRef[] => {
  const refs = db.prepare(
    `SELECT source_id, filename_at_generation, source_revision, instructions_rev
     FROM artifact_sources WHERE owner = ? AND artifact_id = ? ORDER BY ordinal ASC`
  ).all(row.owner, row.id);
  return refs.map(ref => {
    const sourceId = String(ref.source_id);
    const live = get_owned_notebook_source(db, row.owner, row.notebookId, sourceId);
    return {
      id: sourceId,
      filename: String(ref.filename_at_generation),
      revision: Number(ref.source_revision),
      instructionsRev: Number(ref.instructions_rev),
      available: live !== null && live.state === 'ready',
    };
  });
};

export const map_artifact_row = (db: DatabaseSync, row: OwnedArtifactRow): Artifact => ({
  id: row.id,
  kind: row.kind,
  notebookId: row.notebookId,
  title: row.title,
  description: row.description,
  provenance: (row.legacy ? 'legacy' : 'recorded') as ArtifactProvenance,
  config: parse_config(row.configJson),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  revision: row.revision,
  sources: load_sources(db, row),
  citations: hydrate_citations(db, row.owner, row.citationsJson),
});

const to_summary = (artifact: Artifact): ArtifactSummary => {
  const { citations, ...rest } = artifact;
  return { ...rest, citationCount: citations.length };
};

const artifact_payload = (db: DatabaseSync, row: OwnedArtifactRow, adapter: PayloadAdapter | null, schema = 'main'): { payload: unknown; downloadUrl: string | null } => {
  const downloadUrl = adapter?.downloadUrl?.(row.payloadId) ?? null;
  if (adapter?.readContent) return { payload: adapter.readContent(db, schema, row), downloadUrl };
  return { payload: parse_json(row.payloadJson), downloadUrl };
};

const validated_content = (adapter: PayloadAdapter, content: unknown): unknown => {
  try { return adapter.validateContent?.(content) ?? content; }
  catch (err) {
    if (err instanceof WorkspaceError) throw err;
    throw new WorkspaceError('bad_request', 'artifact content is invalid');
  }
};

export const link_artifact_cards_in_tx = (tx: DatabaseSync, owner: string, artifactId: UUID, cardIds: readonly string[]): void => {
  if (!tx.isTransaction) throw new Error('link_artifact_cards_in_tx requires an active transaction');
  const insert = tx.prepare('INSERT INTO artifact_cards (owner, artifact_id, card_id) VALUES (?, ?, ?)');
  for (const cardId of cardIds) insert.run(owner, artifactId, cardId);
};

const live_citations = (tx: DatabaseSync, owner: string, sourceIds: readonly UUID[], citations: readonly StoredCitation[]): StoredCitation[] =>
  verify_stored_citations_before_commit_in_tx(tx, owner, citations, sourceIds).filter((citation, index, all) => all.findIndex(item => item.id === citation.id) === index);

export const save_artifact_in_tx = (
  tx: DatabaseSync,
  owner: string,
  input: ArtifactCreateInput,
  options: { schema?: string | null; sources?: readonly NotebookSource[]; created?: number } = {}
): Artifact => {
  if (!tx.isTransaction) throw new Error('save_artifact_in_tx requires an active transaction');
  const adapter = require_adapter(input.kind);
  const now = options.created ?? Date.now();
  const title = clean_title(input.title, fallback_title(input.kind, now));
  const description = clean_description(input.description);
  if (!is_uuid(input.payloadId)) throw new WorkspaceError('bad_request', 'artifact payload id must be a uuid');

  const notebook = input.scope?.notebookId
    ? require_owned_notebook(tx, owner, input.scope.notebookId, { requireActive: true })
    : ensure_default_notebook_in_tx(tx, owner, now);
  const sources = options.sources ?? resolve_scoped_sources(tx, owner, notebook.id, input.scope?.sourceIds ?? []);
  if (input.parentArtifactId !== undefined && (!is_uuid(input.parentArtifactId) || !get_owned_artifact_row(tx, owner, input.parentArtifactId))) {
    throw new WorkspaceError('not_found', 'parent artifact not found');
  }
  const config = validate_config(input.kind, {
    version: 1,
    topic: input.topic,
    provider: input.provider,
    model: input.model,
    settings: Object.fromEntries(Object.entries(input.settings ?? {}).filter(([, value]) => value !== undefined)),
    parentArtifactId: input.parentArtifactId,
  });
  const parsedCitations = stored_citations_list_schema.safeParse(input.citations ?? []);
  if (!parsedCitations.success) throw new WorkspaceError('bad_request', 'artifact citations are invalid');
  const citations = live_citations(tx, owner, sources.map(source => source.id), parsedCitations.data);
  const content = input.content === undefined ? null : adapter.validateContent?.(input.content) ?? input.content;
  const payloadJson = content === null ? null : bounded_json(content);

  if (tx.prepare('SELECT 1 FROM artifacts WHERE owner = ? AND kind = ? AND payload_id = ?').get(owner, input.kind, input.payloadId)) {
    throw new WorkspaceError('conflict', 'an artifact already references this payload');
  }
  const schema = options.schema ?? null;
  if (adapter.payloadDb && schema && adapter.verifyPayload !== false && !adapter.exists(tx, schema, owner, input.payloadId)) {
    throw new WorkspaceError('conflict', 'artifact payload was not written');
  }

  const artifactId = randomUUID();
  tx.prepare(
    `INSERT INTO artifacts (id, owner, notebook_id, kind, payload_id, title, description, legacy, config_json, payload_json, citations_json, revision, created, updated, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, ?, ?, NULL)`
  ).run(artifactId, owner, notebook.id, input.kind, input.payloadId, title, description, JSON.stringify(config), payloadJson, JSON.stringify(citations), now, now);
  const insertSource = tx.prepare(
    `INSERT INTO artifact_sources (owner, artifact_id, source_id, ordinal, filename_at_generation, source_revision, instructions_rev)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  sources.forEach((source, ordinal) => {
    insertSource.run(owner, artifactId, source.id, ordinal, source.filename.slice(0, WORKSPACE_LIMITS.FILENAME_MAX), source.revision, source.instructionsRev);
  });
  if (input.cardIds?.length) link_artifact_cards_in_tx(tx, owner, artifactId, input.cardIds);
  const row = get_owned_artifact_row(tx, owner, artifactId);
  if (!row) throw new Error('artifact row missing after insert');
  return map_artifact_row(tx, row);
};

const apply_generated_page_cap = (tx: DatabaseSync, schema: string, key: WorkspacePayloadDbKey): void => {
  if (key !== 'smartnotes' && key !== 'podcasts') return;
  const raw = process.env.PAGELM_GENERATED_DB_BYTES;
  if (raw !== undefined && raw !== '' && !/^[1-9]\d*$/.test(raw)) throw new Error('invalid PAGELM_GENERATED_DB_BYTES');
  const limit = raw ? Number(raw) : 2 * 1024 ** 3;
  const size = Number(tx.prepare(`pragma ${schema}.page_size`).get()?.page_size) || 4096;
  tx.exec(`pragma ${schema}.max_page_count = ${Math.min(4294967294, Math.max(1, Math.floor(limit / size)))}`);
};

const attached_options = (adapter: PayloadAdapter) => ({ payload: { key: adapter.payloadDb as WorkspacePayloadDbKey, initialize: adapter.initialize } });

export const save_artifact = <T>(
  owner: string,
  input: ArtifactCreateInput,
  writePayload?: (context: { tx: DatabaseSync; schema: string }) => T
): { artifact: Artifact; result: T } => {
  const adapter = require_adapter(input.kind);
  if (!adapter.payloadDb) {
    if (writePayload) throw new WorkspaceError('bad_request', `${input.kind} artifacts keep their payload in the catalog`);
    const artifact = with_workspace_db(db => with_workspace_tx(db, tx => save_artifact_in_tx(tx, owner, input)));
    return { artifact, result: undefined as T };
  }
  with_workspace_db(db => {
    if (db.prepare('SELECT 1 FROM artifacts WHERE owner = ? AND kind = ? AND payload_id = ?').get(owner, input.kind, input.payloadId)) {
      throw new WorkspaceError('conflict', 'an artifact already references this payload');
    }
  });
  return with_workspace_attached_tx(attached_options(adapter), (tx, schemas) => {
    const schema = schemas.payload;
    if (!schema) throw new Error('payload schema is required');
    apply_generated_page_cap(tx, schema, adapter.payloadDb as WorkspacePayloadDbKey);
    const result = writePayload?.({ tx, schema }) as T;
    return { artifact: save_artifact_in_tx(tx, owner, input, { schema }), result };
  });
};

const page_of = (rows: { updated: number; id: string }[], limit: number): { nextCursor: string | null } => {
  const last = rows[limit - 1];
  return { nextCursor: rows.length > limit && last ? encode_list_cursor({ updated: last.updated, id: last.id }) : null };
};

export const list_artifacts = (owner: string, input: ArtifactListInput = {}): ArtifactListResult => {
  const { cursor, limit } = parse_list_query({ cursor: input.cursor, limit: input.limit });
  const kind = input.kind ?? null;
  if (kind && !ARTIFACT_KINDS.includes(kind)) throw new WorkspaceError('bad_request', 'invalid artifact kind');
  return with_workspace_db(db => {
    if (input.notebookId) require_owned_notebook(db, owner, input.notebookId);
    const params: (number | string)[] = [owner];
    let where = 'WHERE a.owner = ? AND a.deleted IS NULL';
    if (input.notebookId) { where += ' AND a.notebook_id = ?'; params.push(input.notebookId); }
    if (kind) { where += ' AND a.kind = ?'; params.push(kind); }
    const page = cursor_where_desc_asc(cursor, 'a.updated', 'a.id');
    const rows = db.prepare(
      `SELECT a.id AS id, a.updated AS updated FROM artifacts a ${where} ${page.sql} ORDER BY a.updated DESC, a.id ASC LIMIT ?`
    ).all(...params, ...page.params, limit + 1) as { id: string; updated: number }[];
    const items = rows.slice(0, limit).map(row => {
      const record = get_owned_artifact_row(db, owner, String(row.id));
      if (!record) throw new Error('artifact row missing during list');
      return to_summary(map_artifact_row(db, record));
    });
    return { items, ...page_of(rows, limit) };
  });
};

export const get_artifact = (owner: string, id: string): ArtifactDetail => with_workspace_db(db => {
  const row = get_owned_artifact_row(db, owner, id);
  if (!row) throw new WorkspaceError('not_found', 'artifact not found');
  const adapter = adapters.get(row.kind) ?? null;
  const store = adapter?.payloadDb && adapter.open ? adapter.open() : db;
  const archived = (row.kind === 'chart' || row.kind === 'table' || (row.kind === 'mindmap' && parse_config(row.configJson).settings.style === 'diagram')) && get_owned_notebook(db, owner, row.notebookId)?.archivedAt != null;
  return { ...map_artifact_row(db, row), ...artifact_payload(store, row, adapter), ...(archived ? { notebookArchived: true } : {}) };
});

export const find_artifact_by_payload = (owner: string, kind: ArtifactKind, payloadId: string): Artifact | null => {
  if (!is_uuid(payloadId)) return null;
  return with_workspace_db(db => {
    const row = db.prepare('SELECT id FROM artifacts WHERE owner = ? AND kind = ? AND payload_id = ? AND deleted IS NULL').get(owner, kind, payloadId);
    if (!row) return null;
    const record = get_owned_artifact_row(db, owner, String(row.id));
    return record ? map_artifact_row(db, record) : null;
  });
};

export const patch_artifact = (owner: string, id: string, input: ArtifactPatchInput): ArtifactDetail => {
  const current = with_workspace_db(db => get_owned_artifact_row(db, owner, id));
  if (!current) throw new WorkspaceError('not_found', 'artifact not found');
  const adapter = require_adapter(current.kind);
  const title = input.title === undefined ? null : clean_title(input.title, '');
  if (input.title !== undefined && !title) throw new WorkspaceError('bad_request', 'artifact title is required');
  if (input.title === undefined && input.description === undefined && input.notebookId === undefined && input.content === undefined) {
    throw new WorkspaceError('bad_request', 'at least one mutable field must be provided');
  }
  const description = input.description === undefined ? null : clean_description(input.description);
  if (input.content !== undefined && (!adapter.validateContent || adapter.editable === false)) {
    throw new WorkspaceError('bad_request', `${current.kind} artifacts cannot be edited in place; regenerate instead`);
  }
  const content = input.content === undefined ? null : validated_content(adapter, input.content);
  const payloadJson = content === null ? null : bounded_json(content);

  const run = (tx: DatabaseSync, schema: string | null): ArtifactDetail => {
    const row = get_owned_artifact_row(tx, owner, id);
    if (!row) throw new WorkspaceError('not_found', 'artifact not found');
    if (row.revision !== input.revision) throw new WorkspaceError('stale_revision', 'artifact was modified by another request');
    require_owned_notebook(tx, owner, row.notebookId, { requireActive: true });
    if (input.notebookId !== undefined && input.notebookId !== row.notebookId) {
      const destination = require_owned_notebook(tx, owner, input.notebookId, { requireActive: true });
      const sourceIds = (tx.prepare('SELECT source_id FROM artifact_sources WHERE owner = ? AND artifact_id = ?').all(owner, id) as { source_id: string }[]).map(ref => ref.source_id);
      if (!are_sources_linked_to_notebook(tx, owner, destination.id, sourceIds)) {
        throw new WorkspaceError('conflict', 'all referenced sources must be linked to the destination notebook');
      }
    }
    if (content !== null && adapter.writeContent) {
      if (!schema || !adapter.writeContent(tx, schema, owner, row.payloadId, content)) throw new WorkspaceError('not_found', 'artifact payload not found');
    }
    tx.prepare(
      `UPDATE artifacts SET title = ?, description = ?, notebook_id = ?, payload_json = COALESCE(?, payload_json),
       citations_json = CASE WHEN ? THEN '[]' ELSE citations_json END,
       revision = revision + 1, updated = ?
       WHERE owner = ? AND id = ?`
    ).run(title ?? row.title, description ?? row.description, input.notebookId ?? row.notebookId, payloadJson, Number(payloadJson !== null && payloadJson !== row.payloadJson), Date.now(), owner, id);
    const updated = get_owned_artifact_row(tx, owner, id);
    if (!updated) throw new Error('artifact row missing after update');
    const payload = schema ? artifact_payload(tx, updated, adapter, schema)
      : artifact_payload(adapter.payloadDb && adapter.open ? adapter.open() : tx, updated, adapter);
    return { ...map_artifact_row(tx, updated), ...payload };
  };

  if (content !== null && adapter.writeContent && adapter.payloadDb) {
    return with_workspace_attached_tx(attached_options(adapter), (tx, schemas) => run(tx, schemas.payload ?? null));
  }
  return with_workspace_db(db => with_workspace_tx(db, tx => run(tx, null)));
};

export const delete_artifact = (owner: string, id: string, options: { revision?: number | null } = {}): ArtifactDeleteResult => {
  const row = with_workspace_db(db => get_owned_artifact_row(db, owner, id));
  if (!row) throw new WorkspaceError('not_found', 'artifact not found');
  if (options.revision !== null && options.revision !== undefined && options.revision !== row.revision) {
    throw new WorkspaceError('stale_revision', 'artifact was modified by another request');
  }
  const result = delete_artifact_by_payload(owner, row.kind, row.payloadId);
  if (!result) throw new WorkspaceError('not_found', 'artifact not found');
  return result;
};

export const delete_artifact_by_payload = (owner: string, kind: ArtifactKind, payloadId: string): ArtifactDeleteResult | null => {
  const adapter = adapters.get(kind);
  if (!adapter) return null;
  if (!is_uuid(payloadId)) return null;
  const run = (tx: DatabaseSync, schema: string | null): ArtifactDeleteResult | null => {
    const removed = adapter.remove(tx, schema ?? 'main', owner, payloadId);
    const row = tx.prepare('SELECT id, deleted FROM artifacts WHERE owner = ? AND kind = ? AND payload_id = ?').get(owner, kind, payloadId);
    if (!row) return removed ? { id: payloadId, kind, removed: true, tombstoned: false } : null;
    const artifactId = String(row.id) as UUID;
    if (removed) {
      tx.prepare('DELETE FROM artifacts WHERE owner = ? AND id = ?').run(owner, artifactId);
      return { id: artifactId, kind, removed: true, tombstoned: false };
    }
    if (row.deleted !== null && row.deleted !== undefined) return { id: artifactId, kind, removed, tombstoned: true };
    const now = Date.now();
    tx.prepare('UPDATE artifacts SET deleted = ?, updated = ?, revision = revision + 1 WHERE owner = ? AND id = ?').run(now, now, owner, artifactId);
    return { id: artifactId, kind, removed, tombstoned: true };
  };
  if (adapter.payloadDb) {
    return with_workspace_attached_tx(attached_options(adapter), (tx, schemas) => run(tx, schemas.payload ?? null));
  }
  return with_workspace_db(db => with_workspace_tx(db, tx => run(tx, null)));
};

export const remove_card_from_artifacts = (owner: string, cardId: string): void => {
  with_workspace_db(db => with_workspace_tx(db, tx => {
    const memberships = tx.prepare('SELECT artifact_id FROM artifact_cards WHERE owner = ? AND card_id = ?').all(owner, cardId) as { artifact_id: string }[];
    for (const { artifact_id } of memberships) {
      tx.prepare('DELETE FROM artifact_cards WHERE owner = ? AND artifact_id = ? AND card_id = ?').run(owner, artifact_id, cardId);
      const remaining = Number(tx.prepare('SELECT COUNT(*) AS n FROM artifact_cards WHERE owner = ? AND artifact_id = ?').get(owner, artifact_id)?.n ?? 0);
      if (remaining === 0) {
        const row = tx.prepare('SELECT kind, legacy FROM artifacts WHERE owner = ? AND id = ?').get(owner, artifact_id);
        if (row && Number(row.legacy) === 1) tx.prepare('DELETE FROM artifacts WHERE owner = ? AND id = ?').run(owner, artifact_id);
        else tx.prepare('UPDATE artifacts SET deleted = ?, updated = ?, revision = revision + 1 WHERE owner = ? AND id = ? AND deleted IS NULL').run(Date.now(), Date.now(), owner, artifact_id);
      }
    }
  }));
};

export const ensure_legacy_projection = (owner: string, kinds?: readonly ArtifactKind[]): LegacyProjectionResult[] => project_legacy_artifacts(owner, kinds);

const LEGACY_TABLE: Partial<Record<ArtifactKind, string>> = {
  smartnotes: 'notes',
  podcast: 'podcasts',
  flashcards: 'flashcards',
  report: 'reports',
  video: 'videos',
};

const LEGACY_KINDS = Object.keys(LEGACY_TABLE) as ArtifactKind[];

const legacy_record = (tx: DatabaseSync, schema: string, owner: string, kind: ArtifactKind, payloadId: string, created: number): { title: string; config: ArtifactConfigV1; content: unknown } => {
  const safe = (raw: unknown): string | null => typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, WORKSPACE_LIMITS.TITLE_MAX) : null;
  if (kind === 'podcast') {
    const row = tx.prepare(`SELECT title, style, format_length AS length FROM ${schema}.podcast_meta WHERE owner = ? AND id = ?`).get(owner, payloadId) as { title?: string; style?: string; length?: string } | undefined;
    return { title: safe(row?.title) ?? fallback_title(kind, created), config: sanitize_artifact_config(kind, { version: 1, settings: { style: row?.style ?? 'explainer', length: row?.length ?? 'standard' } }), content: null };
  }
  if (kind === 'report' || kind === 'video') {
    const column = kind === 'report' ? 'report' : 'video';
    const row = tx.prepare(`SELECT ${column} AS payload, topic FROM ${schema}.${LEGACY_TABLE[kind]} WHERE owner = ? AND id = ?`).get(owner, payloadId) as { payload: string; topic: string } | undefined;
    const parsed = parse_json(row?.payload) as Record<string, unknown> | null;
    const settings = kind === 'report' ? { kind: parsed?.kind ?? 'briefing' } : { style: parsed?.style ?? 'editorial' };
    return { title: safe(parsed?.title) ?? safe(row?.topic) ?? fallback_title(kind, created), config: sanitize_artifact_config(kind, { version: 1, topic: row?.topic, settings }), content: null };
  }
  if (kind === 'flashcards') {
    const row = tx.prepare(`SELECT question, answer, tag FROM ${schema}.flashcards WHERE owner = ? AND id = ?`).get(owner, payloadId) as { question: string; answer: string; tag: string } | undefined;
    return { title: safe(row?.tag) ?? fallback_title(kind, created), config: { version: 1, settings: {} }, content: { cards: row ? [{ id: payloadId, question: row.question, answer: row.answer, tag: row.tag }] : [] } };
  }
  return { title: fallback_title(kind, created), config: { version: 1, settings: {} }, content: null };
};

export type LegacyProjectionResult = { kind: ArtifactKind; projected: number; remaining: number };

export const project_legacy_artifacts = (owner: string, kinds: readonly ArtifactKind[] = LEGACY_KINDS): LegacyProjectionResult[] => {
  const results: LegacyProjectionResult[] = [];
  for (const kind of kinds) {
    const adapter = adapters.get(kind);
    const table = LEGACY_TABLE[kind];
    if (!adapter?.payloadDb || !table) continue;
    results.push(with_workspace_attached_tx(attached_options(adapter), (tx, schemas) => {
      const schema = schemas.payload;
      if (!schema) throw new Error('payload schema is required');
      const notebookId = ensure_default_notebook_in_tx(tx, owner).id;
      const missing = `FROM ${schema}.${table} f WHERE f.owner = ? AND NOT EXISTS (SELECT 1 FROM main.artifacts a WHERE a.owner = f.owner AND a.kind = ? AND a.payload_id = f.id)`;
      const rows = tx.prepare(`SELECT f.id AS id, f.created AS created ${missing} ORDER BY f.created ASC, f.id ASC LIMIT ?`).all(owner, kind, LEGACY_PROJECTION_BATCH) as { id: string; created: number }[];
      const insert = tx.prepare(
        `INSERT INTO artifacts (id, owner, notebook_id, kind, payload_id, title, description, legacy, config_json, payload_json, citations_json, revision, created, updated, deleted)
         VALUES (?, ?, ?, ?, ?, ?, '', 1, ?, ?, '[]', 1, ?, ?, NULL)`
      );
      let projected = 0;
      for (const row of rows) {
        if (!is_uuid(String(row.id))) continue;
        const payloadId = String(row.id), created = Number(row.created) || Date.now();
        const record = legacy_record(tx, schema, owner, kind, payloadId, created);
        const artifactId = randomUUID();
        insert.run(artifactId, owner, notebookId, kind, payloadId, record.title, JSON.stringify(record.config), record.content === null ? null : bounded_json(record.content), created, Date.now());
        if (kind === 'flashcards') link_artifact_cards_in_tx(tx, owner, artifactId, [payloadId]);
        projected++;
      }
      const remaining = Number(tx.prepare(`SELECT COUNT(*) AS n ${missing}`).get(owner, kind)?.n ?? 0);
      return { kind, projected, remaining };
    }));
  }
  return results;
};

const CATALOG_ADAPTER: PayloadAdapter = {
  exists: () => true,
  remove: () => true,
};

const contains_html = (value: unknown): boolean => {
  if (typeof value === 'string') return has_injected_html(value);
  if (Array.isArray(value)) return value.some(contains_html);
  if (value && typeof value === 'object') return Object.values(value).some(contains_html);
  return false;
};

const catalog_content = <T extends z.ZodType>(schema: T) => (content: unknown): unknown => {
  const parsed = schema.safeParse(content);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'artifact content is invalid');
  if (contains_html(parsed.data)) throw new WorkspaceError('bad_request', 'HTML markup is not allowed in artifact content');
  return parsed.data;
};

register_payload_adapter('mindmap', { ...CATALOG_ADAPTER, validateContent: catalog_content(z.union([mindmap_schema, diagram_artifact_schema])) });
// Quizzes are generated artifacts: validated on save, but only title and description edits afterwards.
register_payload_adapter('quiz', { ...CATALOG_ADAPTER, editable: false, validateContent: catalog_content(quiz_result_schema) });
register_payload_adapter('chart', { ...CATALOG_ADAPTER, validateContent: catalog_content(chat_artifact_schemas.chart) });
register_payload_adapter('table', { ...CATALOG_ADAPTER, validateContent: catalog_content(chat_artifact_schemas.table) });
