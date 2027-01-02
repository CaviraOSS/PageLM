import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { assert_sqlite_identifier } from '../db/sqlite.ts';
import { ensure_planner_schema } from '../planner/index.ts';
import { extractDetailed } from '../documents/extract.ts';
import { OcrUnavailableError, type OcrReport } from '../documents/ocr.ts';
import {
  compute_source_intel,
  detect_duplicates_in_tx,
  write_source_intel_in_tx,
  type SourceDuplicateWarning,
} from './source-intel.ts';
import {
  clear_source_expansion_rows_in_tx,
  compute_version_diff,
  write_version_snapshot_in_tx,
} from './source-store.ts';
import {
  assert_owner,
  assert_owner_source_quota_in_tx,
  backfill_owner_chat_baseline_in_tx,
  ensure_default_notebook_in_tx,
  map_source_row,
  require_owned_notebook,
  require_owned_source,
  with_workspace_attached_tx,
  with_workspace_db,
  with_workspace_savepoint,
  with_workspace_tx,
} from './db.ts';
import {
  encode_list_cursor,
  has_injected_html,
  is_uuid,
  WORKSPACE_LIMITS,
  WorkspaceError,
  type ListCursor,
  type Notebook,
  type Source,
  type SourceOrigin,
  type SourceState,
  type UUID,
} from './contracts.ts';

export type SourceRecord = Source & {
  bytes: number;
  createdAt: number;
  updatedAt: number;
  originId: string | null;
  originParent: string | null;
};

export type SourceNotebookMembership = {
  id: UUID;
  title: string;
  archivedAt: number | null;
  instructions: string;
  instructionsRev: number;
};

export type SourceDetail = SourceRecord & {
  notebooks: SourceNotebookMembership[];
  chats: number;
};

export type SourceListQuery = {
  cursor?: ListCursor | null;
  limit?: number;
  state?: SourceState;
  origin?: SourceOrigin;
  q?: string;
  notebookId?: UUID;
  tag?: string;
};

export type SourceListPage = { items: SourceRecord[]; nextCursor: string | null };

const RECORD_COLUMNS_S = `s.id AS id, s.filename AS filename, s.mime AS mime, s.origin AS origin, s.origin_id AS origin_id, s.origin_parent AS origin_parent,
  s.state AS state, s.bytes AS bytes, s.page_count AS page_count, s.revision AS revision, s.created AS created, s.updated AS updated,
  CASE WHEN s.original IS NOT NULL THEN 1 ELSE 0 END AS has_original`;

export type SourceSegmentText = { segment: number; page: number | null; label: string | null; text: string };
export type ExtractedSource = {
  text: string;
  segments: SourceSegmentText[];
  pageCount: number | null;
  meta?: Record<string, unknown>;
  ocr?: OcrReport;
};
export type SourceExtractor = (file: { mime: string; data: Buffer; filename?: string }, signal?: AbortSignal) => Promise<ExtractedSource>;

export type IngestOptions = {
  extractor?: SourceExtractor;
  signal?: AbortSignal;
  now?: number;
};

export type UploadSourceInput = { filename: string; mime: string; data: Buffer };
export type TaskFileInput = { taskId: UUID; fileId: UUID };

export type SourceDeletion = {
  id: UUID;
  deleted: boolean;
  detachedChats: number;
  removedNotebooks: number;
};

export const SOURCE_FILE_MAX_BYTES = 1048576;
export const SOURCE_TEXT_MAX_UNITS = 200000;
export const CHUNK_MAX_UNITS = 2000;
export const LIBRARY_BATCH_SIZE = 200;

const task_metadata_schema = z.object({
  title: z.string().optional(),
  files: z.array(z.object({
    id: z.string(),
    filename: z.string().optional(),
    originalName: z.string().optional(),
    mimeType: z.string().optional(),
  })).optional(),
});

const utf8_bytes = (text: string) => Buffer.byteLength(text, 'utf8');

export const sanitize_filename = (raw: string): string => {
  const base = raw.replace(/\\/g, '/').split('/').pop() || '';
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, WORKSPACE_LIMITS.FILENAME_MAX);
};

export const sanitize_mime = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const mime = raw.trim().toLowerCase().split(';')[0].trim().slice(0, WORKSPACE_LIMITS.MIME_MAX);
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(mime) ? mime : null;
};

// Default extractor: page-aware pipeline so PDFs get real 1-based physical page segments and chunks automatically.
export const default_source_extractor: SourceExtractor = async (file, signal) => {
  const result = await extractDetailed({ mime: file.mime, data: file.data, ...(file.filename ? { filename: file.filename } : {}) }, signal);
  return {
    text: result.text,
    pageCount: result.pageCount,
    segments: result.segments.map(seg => ({
      segment: seg.segment,
      page: seg.page,
      label: seg.label ?? null,
      text: seg.text,
    })),
    ...(result.meta ? { meta: result.meta } : {}),
    ...(result.ocr ? { ocr: result.ocr } : {}),
  };
};

export const extraction_failure = (err: unknown): WorkspaceError => {
  const message = err instanceof Error ? err.message : '';
  if (err instanceof OcrUnavailableError || message.startsWith('OCR is not available')) return new WorkspaceError('bad_request', message, 422);
  if (message.startsWith('Scanned PDF has no extractable text')) return new WorkspaceError('bad_request', message, 422);
  if (message === 'document too large' || message === 'document expands too far' || message === 'too many document entries') return new WorkspaceError('payload_too_large', 'document too large');
  if (message === 'unsupported document') return new WorkspaceError('bad_request', 'unsupported document', 415);
  if (message === 'extraction aborted') return new WorkspaceError('bad_request', 'extraction aborted');
  if (message === 'invalid document') return new WorkspaceError('bad_request', 'source has no readable text', 422);
  return new WorkspaceError('bad_request', 'source could not be processed', 422);
};

export const chunk_text = (text: string): { start: number; end: number }[] => {
  const spans: { start: number; end: number }[] = [];
  if (!text.trim()) return spans;
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK_MAX_UNITS);
    if (end < text.length) {
      const window = text.slice(start, end);
      const boundary = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. '));
      let cut = boundary > CHUNK_MAX_UNITS / 2 ? boundary + 1 : end;
      if (cut < end) {
        while (cut > start && /\s/.test(text[cut - 1] || '')) cut--;
      }
      if (cut <= start) cut = end;
      // Never split a UTF-16 surrogate pair.
      const code = text.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) cut--;
      end = cut;
    }
    if (end > start) spans.push({ start, end });
    start = end;
  }
  return spans;
};

export const normalize_extracted = (extracted: ExtractedSource): ExtractedSource => {
  const segments = extracted.segments.filter(seg => seg.text.trim().length > 0).map((seg, index) => ({
    segment: index + 1,
    page: seg.page === null || seg.page === undefined ? null : Math.max(1, Math.floor(seg.page)),
    label: seg.label ? seg.label.slice(0, WORKSPACE_LIMITS.ANCHOR_LABEL_MAX) : null,
    text: seg.text,
  }));
  const total = segments.reduce((sum, seg) => sum + seg.text.length, 0);
  if (!segments.length) throw new WorkspaceError('bad_request', 'source has no readable text', 422);
  if (total > SOURCE_TEXT_MAX_UNITS) throw new WorkspaceError('payload_too_large', 'document too large');
  const pageCount = extracted.pageCount === null || extracted.pageCount === undefined
    ? null
    : Math.max(1, Math.floor(extracted.pageCount));
  if (pageCount !== null && segments.some(seg => seg.page !== null && seg.page > pageCount)) {
    throw new WorkspaceError('bad_request', 'extracted page exceeds page count', 422);
  }
  return { text: segments.map(seg => seg.text).join('\n\n'), segments, pageCount };
};

export const write_source_text_in_tx = (db: DatabaseSync, owner: string, sourceId: UUID, extracted: ExtractedSource): number => {
  if (!db.isTransaction) throw new Error('write_source_text_in_tx requires an active transaction');
  const normalized = normalize_extracted(extracted);
  db.prepare('DELETE FROM source_segments WHERE owner = ? AND source_id = ?').run(owner, sourceId);
  const insertSegment = db.prepare(
    'INSERT INTO source_segments (owner, source_id, segment, page, label, text) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertChunk = db.prepare(
    'INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  let chunks = 0;
  for (const seg of normalized.segments) {
    insertSegment.run(owner, sourceId, seg.segment, seg.page, seg.label, seg.text);
    chunk_text(seg.text).forEach((span, ordinal) => {
      insertChunk.run(randomUUID(), owner, sourceId, seg.segment, ordinal, span.start, span.end);
      chunks++;
    });
  }
  return chunks;
};

export const text_bytes_of = (extracted: ExtractedSource): number =>
  extracted.segments.reduce((sum, seg) => sum + utf8_bytes(seg.text), 0);

const map_record = (row: Record<string, unknown>): SourceRecord => ({
  ...map_source_row(row),
  bytes: Number(row.bytes ?? 0),
  createdAt: Number(row.created),
  updatedAt: Number(row.updated),
  originId: row.origin_id === null || row.origin_id === undefined ? null : String(row.origin_id),
  originParent: row.origin_parent === null || row.origin_parent === undefined ? null : String(row.origin_parent),
});

const RECORD_COLUMNS = `id, filename, mime, origin, origin_id, origin_parent, state, bytes, page_count, revision, created, updated,
  CASE WHEN original IS NOT NULL THEN 1 ELSE 0 END AS has_original`;

export const get_source_record_in_tx = (db: DatabaseSync, owner: string, sourceId: string, options: { includeDeleted?: boolean } = {}): SourceRecord | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;
  const row = db.prepare(
    `SELECT ${RECORD_COLUMNS} FROM library_sources WHERE owner = ? AND id = ? ${options.includeDeleted ? '' : "AND state <> 'deleted'"}`
  ).get(safeOwner, sourceId);
  return row ? map_record(row) : null;
};

export const get_source_record = (owner: string, sourceId: string): SourceRecord | null =>
  with_workspace_db(db => get_source_record_in_tx(db, owner, sourceId));

export const source_notebooks_in_tx = (db: DatabaseSync, owner: string, sourceId: UUID): SourceNotebookMembership[] => {
  const rows = db.prepare(
    `SELECT n.id AS id, n.title AS title, n.archived AS archived, ns.instructions AS instructions, ns.instructions_rev AS instructions_rev
     FROM notebook_sources ns
     JOIN notebooks n ON n.owner = ns.owner AND n.id = ns.notebook_id
     WHERE ns.owner = ? AND ns.source_id = ?
     ORDER BY ns.added ASC, n.id ASC`
  ).all(assert_owner(owner), sourceId);
  return rows.map(row => ({
    id: String(row.id),
    title: String(row.title),
    archivedAt: row.archived === null || row.archived === undefined ? null : Number(row.archived),
    instructions: String(row.instructions ?? ''),
    instructionsRev: Number(row.instructions_rev ?? 1),
  }));
};

export const source_detail_in_tx = (db: DatabaseSync, owner: string, sourceId: UUID): SourceDetail | null => {
  const record = get_source_record_in_tx(db, owner, sourceId);
  if (!record) return null;
  const chats = Number(
    db.prepare('SELECT COUNT(*) AS n FROM chat_sources WHERE owner = ? AND source_id = ?').get(assert_owner(owner), sourceId)?.n ?? 0
  );
  return { ...record, notebooks: source_notebooks_in_tx(db, owner, sourceId), chats };
};

export const get_source_detail = (owner: string, sourceId: UUID): SourceDetail | null =>
  with_workspace_db(db => source_detail_in_tx(db, owner, sourceId));

// Legacy chat documents become library sources with the same ID: one text segment, stable chunks, linked to the default notebook and chat.
export const backfill_legacy_chat_sources_in_tx = (
  db: DatabaseSync,
  owner: string,
  options: { batchSize?: number; now?: number } = {}
): { created: number; remaining: number; defaultNotebook: Notebook } => {
  if (!db.isTransaction) throw new Error('backfill_legacy_chat_sources_in_tx requires an active transaction');
  const safeOwner = assert_owner(owner);
  const batchSize = Math.max(1, Math.min(LIBRARY_BATCH_SIZE, Math.floor(options.batchSize ?? LIBRARY_BATCH_SIZE)));
  const now = options.now ?? Date.now();
  const { defaultNotebook } = backfill_owner_chat_baseline_in_tx(db, safeOwner, { batchSize, now });
  const rows = db.prepare(
    `SELECT d.id AS id, d.chat AS chat, d.filename AS filename, d.content AS content
     FROM documents d
     JOIN chats c ON c.id = d.chat
     LEFT JOIN library_sources s ON s.owner = c.owner AND s.id = d.id
     WHERE c.owner = ? AND d.id IS NOT NULL AND s.id IS NULL
     ORDER BY d.rowid ASC LIMIT ?`
  ).all(safeOwner, batchSize);
  let created = 0;
  for (const row of rows) {
    const id = String(row.id);
    const content = String(row.content ?? '');
    db.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, ?, NULL, 'legacy-chat', ?, ?, 'ready', NULL, 0, NULL, 1, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    ).run(id, safeOwner, sanitize_filename(String(row.filename)) || 'document', id, String(row.chat), now, now);
    if (!db.prepare('SELECT 1 FROM library_sources WHERE owner = ? AND id = ?').get(safeOwner, id)) continue;
    try {
      with_workspace_savepoint(db, 'legacy_source_text', tx => {
        if (content.trim()) write_source_text_in_tx(tx, safeOwner, id, { text: content, segments: [{ segment: 1, page: null, label: null, text: content }], pageCount: null });
      });
    } catch {
      // Unreadable legacy text is kept as a placeholder rather than failing the owner's whole library view.
      db.prepare("UPDATE library_sources SET state = 'unavailable' WHERE owner = ? AND id = ?").run(safeOwner, id);
    }
    db.prepare(
      `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
       VALUES (?, ?, ?, '', 1, ?, ?) ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`
    ).run(safeOwner, defaultNotebook.id, id, now, now);
    db.prepare(
      'INSERT INTO chat_sources (owner, chat_id, source_id, attached) VALUES (?, ?, ?, ?) ON CONFLICT(owner, chat_id, source_id) DO NOTHING'
    ).run(safeOwner, String(row.chat), id, now);
    created++;
  }
  const remaining = Number(
    db.prepare(
      `SELECT COUNT(*) AS n FROM documents d
       JOIN chats c ON c.id = d.chat
       LEFT JOIN library_sources s ON s.owner = c.owner AND s.id = d.id
       WHERE c.owner = ? AND d.id IS NOT NULL AND s.id IS NULL`
    ).get(safeOwner)?.n ?? 0
  );
  return { created, remaining, defaultNotebook };
};

// Planner task files are projected as pending stubs (metadata only, no BLOBs) into the owner's default notebook.
export const project_planner_stubs_in_tx = (
  db: DatabaseSync,
  owner: string,
  options: { batchSize?: number; now?: number; alias?: string } = {}
): { created: number; unavailable: number; remaining: number } => {
  if (!db.isTransaction) throw new Error('project_planner_stubs_in_tx requires an active transaction');
  const PLANNER_SCHEMA = assert_sqlite_identifier(options.alias ?? 'payload', 'planner schema');
  const safeOwner = assert_owner(owner);
  const batchSize = Math.max(1, Math.min(LIBRARY_BATCH_SIZE, Math.floor(options.batchSize ?? LIBRARY_BATCH_SIZE)));
  const now = options.now ?? Date.now();
  const defaultNotebook = ensure_default_notebook_in_tx(db, safeOwner, now);

  const missing = db.prepare(
    `SELECT f.id AS file_id, t.id AS task_id, t.data AS task
     FROM ${PLANNER_SCHEMA}.task_files f
     JOIN ${PLANNER_SCHEMA}.tasks t ON t.id = f.task
     LEFT JOIN main.library_sources s ON s.owner = t.owner AND s.origin = 'planner' AND s.origin_id = f.id
     WHERE t.owner = ? AND s.id IS NULL
     ORDER BY f.id ASC LIMIT ?`
  ).all(safeOwner, batchSize);
  let created = 0;
  const insert = db.prepare(
    `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
     VALUES (?, ?, ?, ?, 'planner', ?, ?, 'pending', NULL, 0, NULL, 1, ?, ?)
     ON CONFLICT(id) DO NOTHING`
  );
  const link = db.prepare(
    `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
     VALUES (?, ?, ?, '', 1, ?, ?) ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`
  );
  for (const row of missing) {
    const parsed = task_metadata_schema.safeParse(JSON.parse(String(row.task)));
    const meta = parsed.success ? parsed.data.files?.find(file => file.id === String(row.file_id)) : undefined;
    const fileId = String(row.file_id);
    const filename = sanitize_filename(meta?.originalName || meta?.filename || '') || 'file';
    const mime = sanitize_mime(meta?.mimeType);
    const id = randomUUID();
    insert.run(id, safeOwner, filename, mime, fileId, String(row.task_id), now, now);
    if (!db.prepare('SELECT 1 FROM library_sources WHERE owner = ? AND id = ?').get(safeOwner, id)) continue;
    link.run(safeOwner, defaultNotebook.id, id, now, now);
    created++;
  }

  // A stub whose planner task or file was deleted becomes unavailable; promoted copies persist as library material.
  const unavailable = Number(
    db.prepare(
      `UPDATE library_sources SET state = 'unavailable', updated = ?
       WHERE owner = ? AND origin = 'planner' AND state = 'pending'
         AND NOT EXISTS (
           SELECT 1 FROM ${PLANNER_SCHEMA}.task_files f
           JOIN ${PLANNER_SCHEMA}.tasks t ON t.id = f.task
           WHERE t.owner = library_sources.owner AND f.id = library_sources.origin_id
         )`
    ).run(now, safeOwner).changes
  );
  const remaining = Number(
    db.prepare(
      `SELECT COUNT(*) AS n FROM ${PLANNER_SCHEMA}.task_files f
       JOIN ${PLANNER_SCHEMA}.tasks t ON t.id = f.task
       LEFT JOIN main.library_sources s ON s.owner = t.owner AND s.origin = 'planner' AND s.origin_id = f.id
       WHERE t.owner = ? AND s.id IS NULL`
    ).get(safeOwner)?.n ?? 0
  );
  return { created, unavailable, remaining };
};

export const initialize_owner_library_in_tx = (
  db: DatabaseSync,
  owner: string,
  options: { batchSize?: number; now?: number; alias?: string } = {}
): { legacy: { created: number; remaining: number }; planner: { created: number; unavailable: number; remaining: number } } => {
  if (!db.isTransaction) throw new Error('initialize_owner_library_in_tx requires an active transaction');
  const legacy = backfill_legacy_chat_sources_in_tx(db, owner, options);
  const planner = project_planner_stubs_in_tx(db, owner, options);
  return { legacy: { created: legacy.created, remaining: legacy.remaining }, planner };
};

export const library_tx = <T>(fn: (db: DatabaseSync, plannerAlias: string) => T, mainOverridePath?: string): T =>
  with_workspace_attached_tx(
    { payload: { key: 'planner', initialize: ensure_planner_schema }, mainOverridePath },
    (db, schemas) => fn(db, schemas.payload ?? 'payload')
  );

// Scoped queries initialize their owner before returning: bounded batches, resumable, never a global sweep.
export const initialize_owner_library = (owner: string, options: { maxBatches?: number; now?: number } = {}): void => {
  const safeOwner = assert_owner(owner);
  const maxBatches = Math.max(1, Math.min(25, options.maxBatches ?? 5));
  for (let i = 0; i < maxBatches; i++) {
    const result = library_tx((db, alias) => initialize_owner_library_in_tx(db, safeOwner, { now: options.now, alias }));
    if (result.legacy.remaining === 0 && result.planner.remaining === 0) return;
  }
};

export const list_sources = (owner: string, query: SourceListQuery = {}): SourceListPage => {
  const safeOwner = assert_owner(owner);
  const limit = Math.max(1, Math.min(WORKSPACE_LIMITS.LIST_LIMIT_MAX, Math.floor(query.limit ?? WORKSPACE_LIMITS.LIST_LIMIT_DEFAULT)));
  const q = (query.q ?? '').trim().slice(0, 120);
  if (query.state && !['pending', 'ready', 'unavailable', 'deleted'].includes(query.state)) {
    throw new WorkspaceError('bad_request', 'invalid source state filter');
  }
  if (query.origin && !['upload', 'legacy-chat', 'planner'].includes(query.origin)) {
    throw new WorkspaceError('bad_request', 'invalid source origin filter');
  }
  initialize_owner_library(safeOwner);
  return with_workspace_db(db => {
    const params: (number | string)[] = [safeOwner];
    const filters: string[] = ["s.state <> 'deleted'"];
    if (query.state) { filters.push('s.state = ?'); params.push(query.state); }
    if (query.origin) { filters.push('s.origin = ?'); params.push(query.origin); }
    if (q) { filters.push("instr(lower(s.filename), lower(?)) > 0"); params.push(q); }
    if (query.tag) {
      const tag = query.tag.trim().toLowerCase().slice(0, 40);
      if (!tag) throw new WorkspaceError('bad_request', 'invalid tag filter');
      filters.push('EXISTS (SELECT 1 FROM source_tags st WHERE st.owner = s.owner AND st.source_id = s.id AND st.tag = ?)');
      params.push(tag);
    }
    if (query.notebookId) {
      require_owned_notebook(db, safeOwner, query.notebookId);
      filters.push('EXISTS (SELECT 1 FROM notebook_sources ns WHERE ns.owner = s.owner AND ns.source_id = s.id AND ns.notebook_id = ?)');
      params.push(query.notebookId);
    }
    const cursor = query.cursor ?? null;
    const cursorSql = cursor ? 'AND (s.updated < ? OR (s.updated = ? AND s.id > ?))' : '';
    const cursorParams = cursor ? [cursor.updated, cursor.updated, cursor.id] : [];
    const rows = db.prepare(
      `SELECT ${RECORD_COLUMNS_S}
       FROM library_sources s WHERE s.owner = ? AND ${filters.join(' AND ')} ${cursorSql}
       ORDER BY s.updated DESC, s.id ASC LIMIT ?`
    ).all(...params, ...cursorParams, limit + 1);
    const items = rows.slice(0, limit).map(map_record);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > limit && last ? encode_list_cursor({ updated: last.updatedAt, id: last.id }) : null,
    };
  });
};

const EXTENSION_MIME: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv',
  epub: 'application/epub+zip',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  bib: 'application/x-bibtex',
  ris: 'application/x-research-info-systems',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', tif: 'image/tiff', tiff: 'image/tiff',
};
const extension_mime = (filename: string): string | null => {
  const ext = filename.toLowerCase().split('.').pop() || '';
  return Object.prototype.hasOwnProperty.call(EXTENSION_MIME, ext) ? EXTENSION_MIME[ext] : null;
};

export const assert_upload_input = (input: UploadSourceInput): UploadSourceInput => {
  const filename = sanitize_filename(input.filename || '');
  if (!filename) throw new WorkspaceError('bad_request', 'filename is required');
  if (!Buffer.isBuffer(input.data) || !input.data.length) throw new WorkspaceError('bad_request', 'file is empty');
  if (input.data.length > SOURCE_FILE_MAX_BYTES) throw new WorkspaceError('payload_too_large', 'document too large');
  const declared = sanitize_mime(input.mime);
  const ext = filename.toLowerCase().split('.').pop() || '';
  const byExtension = extension_mime(filename);
  // Browsers often send generic MIME types for plain text or zipped formats; the extension decides for those encodings.
  const generic = !declared || declared === 'application/octet-stream' || declared === 'text/plain' || declared === 'application/zip' || declared === 'application/x-zip-compressed';
  const specialized = ['epub', 'pptx', 'xlsx', 'csv', 'bib', 'ris', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'tif', 'tiff'].includes(ext);
  const mime = generic && byExtension ? (specialized || !declared ? byExtension : declared) : declared || byExtension || 'application/octet-stream';
  return { filename, mime, data: input.data };
};

export type CreatedSourceDetail = SourceDetail & { ingestWarnings?: SourceDuplicateWarning[] };

export type ExtractedSourceInput = {
  filename: string;
  mime: string;
  extracted: ExtractedSource;
  original?: Buffer | null;
  meta?: Record<string, unknown>;
  ocr?: OcrReport;
  notebookId?: UUID;
  instructions?: string;
  now?: number;
  subject?: string | null;
  sourceTypeHint?: string;
};

// Shared persistence for uploads and URL/Zotero/transcript imports: text, chunks, intel, tags, warnings and initial version snapshot.
export const create_extracted_source = (
  owner: string,
  input: ExtractedSourceInput
): CreatedSourceDetail => {
  const safeOwner = assert_owner(owner);
  const filename = sanitize_filename(input.filename || '') || 'source';
  const mime = sanitize_mime(input.mime) ?? 'application/octet-stream';
  const extracted = normalize_extracted(input.extracted);
  const instructions = (input.instructions ?? '').trim();
  if (instructions.length > WORKSPACE_LIMITS.INSTRUCTIONS_MAX || has_injected_html(instructions)) {
    throw new WorkspaceError('bad_request', 'invalid source instructions');
  }
  const original = input.original && input.original.length ? input.original : null;
  const now = input.now ?? Date.now();
  const meta = {
    ...(input.meta ?? {}),
    ...(input.extracted.meta ?? {}),
    ...(input.ocr ? { lowTextPages: input.ocr.lowTextPages, ocrPages: input.ocr.ocrPages, ocrEngine: input.ocr.engine } : {}),
  };
  const intel = compute_source_intel({
    text: extracted.text,
    meta,
    filename,
    mime,
    original,
    ocrStatus: input.ocr?.status ?? 'not_needed',
    ocrDetail: input.ocr?.detail ?? null,
    subject: input.subject ?? null,
    sourceTypeHint: input.sourceTypeHint,
  });
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    assert_owner_source_quota_in_tx(tx, safeOwner, (original?.length ?? 0) + text_bytes_of(extracted));
    const warnings = detect_duplicates_in_tx(tx, safeOwner, {
      contentSha256: intel.contentSha256,
      simhash: intel.simhash,
      signature: intel.signature,
    });
    const id = randomUUID();
    tx.prepare(
      `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
       VALUES (?, ?, ?, ?, 'upload', NULL, NULL, 'ready', ?, ?, ?, 1, ?, ?)`
    ).run(id, safeOwner, filename, mime, original, original?.length ?? 0, extracted.pageCount, now, now);
    write_source_text_in_tx(tx, safeOwner, id, extracted);
    write_source_intel_in_tx(tx, safeOwner, id, intel, now);
    write_version_snapshot_in_tx(
      tx, safeOwner, id,
      { revision: 1, filename, mime, bytes: original?.length ?? 0, pageCount: extracted.pageCount },
      { text: extracted.text, segments: extracted.segments, pageCount: extracted.pageCount },
      compute_version_diff(null, 1, null, extracted),
      now
    );
    if (input.notebookId) {
      require_owned_notebook(tx, safeOwner, input.notebookId, { requireActive: true });
      tx.prepare(
        `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
         VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`
      ).run(safeOwner, input.notebookId, id, instructions, now, now);
    }
    const detail = source_detail_in_tx(tx, safeOwner, id);
    if (!detail) throw new Error('failed to read imported source');
    return { ...detail, ingestWarnings: warnings };
  }));
};

export const create_upload_source = async (
  owner: string,
  rawInput: UploadSourceInput,
  options: IngestOptions & { notebookId?: UUID; instructions?: string } = {}
): Promise<CreatedSourceDetail> => {
  const safeOwner = assert_owner(owner);
  const input = assert_upload_input(rawInput);
  const instructions = (options.instructions ?? '').trim();
  if (instructions.length > WORKSPACE_LIMITS.INSTRUCTIONS_MAX || has_injected_html(instructions)) {
    throw new WorkspaceError('bad_request', 'invalid source instructions');
  }
  const rawExtracted = await run_extractor(options.extractor ?? default_source_extractor, { mime: input.mime, data: input.data, filename: input.filename }, options.signal);
  const extracted = normalize_extracted(rawExtracted);
  return create_extracted_source(safeOwner, {
    filename: input.filename,
    mime: input.mime,
    extracted,
    original: input.data,
    meta: rawExtracted.meta,
    ocr: rawExtracted.ocr,
    notebookId: options.notebookId,
    instructions,
    now: options.now,
  });
};

export const update_source_version = async (
  owner: string,
  sourceId: UUID,
  rawInput: UploadSourceInput,
  options: IngestOptions = {}
): Promise<CreatedSourceDetail> => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  const input = assert_upload_input(rawInput);
  const existing = get_source_record(safeOwner, sourceId);
  if (!existing) throw new WorkspaceError('not_found', 'source not found');
  if (existing.state !== 'ready') throw new WorkspaceError('conflict', 'only ready sources can be updated');
  const oldSegments = with_workspace_db(tx => tx.prepare(
    'SELECT segment, page, label, text FROM source_segments WHERE owner = ? AND source_id = ? ORDER BY segment ASC'
  ).all(safeOwner, sourceId).map(row => ({
    segment: Number(row.segment),
    page: row.page === null || row.page === undefined ? null : Number(row.page),
    label: row.label === null || row.label === undefined ? null : String(row.label),
    text: String(row.text),
  })));
  const oldExtracted: ExtractedSource = {
    text: oldSegments.map(seg => seg.text).join('\n\n'),
    segments: oldSegments,
    pageCount: existing.pageCount,
  };
  const rawExtracted = await run_extractor(options.extractor ?? default_source_extractor, { mime: input.mime, data: input.data, filename: input.filename }, options.signal);
  const extracted = normalize_extracted(rawExtracted);
  const now = options.now ?? Date.now();
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    const record = get_source_record_in_tx(tx, safeOwner, sourceId);
    if (!record) throw new WorkspaceError('not_found', 'source not found');
    if (record.state !== 'ready') throw new WorkspaceError('conflict', 'only ready sources can be updated');
    const oldTextBytes = text_bytes_of(oldExtracted);
    const nextBytes = (input.data?.length ?? 0) + text_bytes_of(extracted);
    const delta = nextBytes - (record.bytes + oldTextBytes);
    if (delta > 0) assert_owner_source_quota_in_tx(tx, safeOwner, delta);

    const oldMetaRow = tx.prepare('SELECT meta_json, ocr_status, ocr_detail FROM source_intel WHERE owner = ? AND source_id = ?').get(safeOwner, sourceId);
    let oldMeta: Record<string, unknown> = {};
    if (oldMetaRow) {
      try { oldMeta = JSON.parse(String(oldMetaRow.meta_json)) as Record<string, unknown>; } catch { oldMeta = {}; }
    }
    // Ensure the prior revision always has an inspectable snapshot.
    const oldVersionExists = tx.prepare('SELECT 1 FROM source_versions WHERE owner = ? AND source_id = ? AND revision = ?').get(safeOwner, sourceId, record.revision);
    if (!oldVersionExists) {
      write_version_snapshot_in_tx(
        tx, safeOwner, sourceId,
        { revision: record.revision, filename: record.filename, mime: record.mime, bytes: record.bytes, pageCount: record.pageCount },
        oldExtracted,
        compute_version_diff(null, record.revision, null, oldExtracted),
        record.createdAt
      );
    }
    const nextRevision = record.revision + 1;
    const diff = compute_version_diff(record.revision, nextRevision, oldExtracted, extracted);
    const freshMeta = rawExtracted.meta ?? {};
    const sameSourceType = !freshMeta.sourceType || !oldMeta.sourceType || freshMeta.sourceType === oldMeta.sourceType;
    const meta = {
      ...(sameSourceType ? oldMeta : {}),
      ...freshMeta,
      ...(rawExtracted.ocr ? { lowTextPages: rawExtracted.ocr.lowTextPages, ocrPages: rawExtracted.ocr.ocrPages, ocrEngine: rawExtracted.ocr.engine } : {}),
    };
    const intel = compute_source_intel({
      text: extracted.text,
      meta,
      filename: input.filename,
      mime: input.mime,
      original: input.data,
      ocrStatus: rawExtracted.ocr?.status ?? 'not_needed',
      ocrDetail: rawExtracted.ocr?.detail ?? null,
    });
    const warnings = detect_duplicates_in_tx(tx, safeOwner, {
      contentSha256: intel.contentSha256,
      simhash: intel.simhash,
      signature: intel.signature,
    }, sourceId);
    tx.prepare(
      `UPDATE library_sources SET filename = ?, mime = ?, original = ?, bytes = ?, page_count = ?, revision = ?, updated = ?
       WHERE owner = ? AND id = ?`
    ).run(input.filename, input.mime, input.data, input.data.length, extracted.pageCount, nextRevision, now, safeOwner, sourceId);
    write_source_text_in_tx(tx, safeOwner, sourceId, extracted);
    write_source_intel_in_tx(tx, safeOwner, sourceId, intel, now);
    write_version_snapshot_in_tx(
      tx, safeOwner, sourceId,
      { revision: nextRevision, filename: input.filename, mime: input.mime, bytes: input.data.length, pageCount: extracted.pageCount },
      extracted,
      diff,
      now
    );
    const detail = source_detail_in_tx(tx, safeOwner, sourceId);
    if (!detail) throw new Error('failed to read updated source');
    return { ...detail, ingestWarnings: warnings };
  }));
};

const run_extractor = async (extractor: SourceExtractor, file: { mime: string; data: Buffer; filename?: string }, signal?: AbortSignal): Promise<ExtractedSource> => {
  try {
    return await extractor(file, signal);
  } catch (err) {
    throw extraction_failure(err);
  }
};

const inflight = new Map<string, Promise<SourceDetail>>();

type TaskFileClaim = { sourceId: UUID; data: Buffer; mime: string; filename: string; ready: boolean };

const claim_task_file = (owner: string, input: TaskFileInput, now: number): TaskFileClaim =>
  library_tx((db, PLANNER_SCHEMA) => {
    const safeOwner = assert_owner(owner);
    initialize_owner_library_in_tx(db, safeOwner, { now, alias: PLANNER_SCHEMA });
    const file = db.prepare(
      `SELECT f.data AS data, t.data AS task FROM ${PLANNER_SCHEMA}.task_files f
       JOIN ${PLANNER_SCHEMA}.tasks t ON t.id = f.task
       WHERE t.owner = ? AND t.id = ? AND f.id = ?`
    ).get(safeOwner, input.taskId, input.fileId);
    if (!file || !(file.data instanceof Uint8Array)) {
      db.prepare(
        "UPDATE library_sources SET state = 'unavailable', updated = ? WHERE owner = ? AND origin = 'planner' AND origin_id = ? AND state = 'pending'"
      ).run(now, safeOwner, input.fileId);
      throw new WorkspaceError('not_found', 'task file not found');
    }
    const data = Buffer.from(file.data as Uint8Array);
    if (data.length > SOURCE_FILE_MAX_BYTES) throw new WorkspaceError('payload_too_large', 'document too large');
    const existing = db.prepare(
      `SELECT ${RECORD_COLUMNS} FROM library_sources WHERE owner = ? AND origin = 'planner' AND origin_id = ?`
    ).get(safeOwner, input.fileId);
    if (existing) {
      const record = map_record(existing);
      if (record.state === 'ready') return { sourceId: record.id, data, mime: record.mime || 'application/octet-stream', filename: record.filename, ready: true };
      if (record.state === 'deleted') throw new WorkspaceError('conflict', 'this file was removed from the library; upload it again to add it back', 409);
    }
    const parsed = task_metadata_schema.safeParse(JSON.parse(String(file.task)));
    const meta = parsed.success ? parsed.data.files?.find(item => item.id === String(input.fileId)) : undefined;
    const filename = sanitize_filename(meta?.originalName || meta?.filename || '') || 'file';
    const mime = sanitize_mime(meta?.mimeType) || 'application/octet-stream';
    let sourceId = existing ? String(existing.id) : randomUUID();
    if (!existing) {
      const defaultNotebook = ensure_default_notebook_in_tx(db, safeOwner, now);
      db.prepare(
        `INSERT INTO library_sources (id, owner, filename, mime, origin, origin_id, origin_parent, state, original, bytes, page_count, revision, created, updated)
         VALUES (?, ?, ?, ?, 'planner', ?, ?, 'pending', NULL, 0, NULL, 1, ?, ?) ON CONFLICT(id) DO NOTHING`
      ).run(sourceId, safeOwner, filename, mime, String(input.fileId), String(input.taskId), now, now);
      db.prepare(
        `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
         VALUES (?, ?, ?, '', 1, ?, ?) ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`
      ).run(safeOwner, defaultNotebook.id, sourceId, now, now);
    } else {
      db.prepare('UPDATE library_sources SET state = ?, filename = ?, mime = ?, updated = ? WHERE owner = ? AND id = ?')
        .run('pending', filename, mime, now, safeOwner, sourceId);
    }
    return { sourceId, data, mime, filename, ready: false };
  });

const commit_task_file = (
  owner: string,
  claim: TaskFileClaim,
  extracted: ExtractedSource,
  input: TaskFileInput,
  now: number,
  extras: { meta?: Record<string, unknown>; ocr?: OcrReport } = {}
): SourceDetail =>
  library_tx((db, PLANNER_SCHEMA) => {
    const safeOwner = assert_owner(owner);
    const record = get_source_record_in_tx(db, safeOwner, claim.sourceId, { includeDeleted: true });
    if (!record) throw new WorkspaceError('not_found', 'source not found');
    if (record.state === 'ready') return source_detail_in_tx(db, safeOwner, claim.sourceId) as SourceDetail;
    if (record.state === 'deleted') throw new WorkspaceError('conflict', 'this file was removed from the library; upload it again to add it back', 409);
    // Re-check the task file under the write lock before the single-flight pending -> ready transition.
    const present = db.prepare(
      `SELECT length(f.data) AS n FROM ${PLANNER_SCHEMA}.task_files f
       JOIN ${PLANNER_SCHEMA}.tasks t ON t.id = f.task
       WHERE t.owner = ? AND t.id = ? AND f.id = ?`
    ).get(safeOwner, input.taskId, input.fileId);
    if (!present || Number(present.n) !== claim.data.length) {
      db.prepare("UPDATE library_sources SET state = 'unavailable', updated = ? WHERE owner = ? AND id = ? AND state = 'pending'")
        .run(now, safeOwner, claim.sourceId);
      throw new WorkspaceError('not_found', 'task file not found');
    }
    assert_owner_source_quota_in_tx(db, safeOwner, claim.data.length + text_bytes_of(extracted));
    db.prepare(
      `UPDATE library_sources SET state = 'ready', original = ?, bytes = ?, page_count = ?, updated = ?
       WHERE owner = ? AND id = ? AND state = 'pending'`
    ).run(claim.data, claim.data.length, extracted.pageCount, now, safeOwner, claim.sourceId);
    write_source_text_in_tx(db, safeOwner, claim.sourceId, extracted);
    const meta = {
      ...(extras.meta ?? {}),
      ...(extras.ocr ? { lowTextPages: extras.ocr.lowTextPages, ocrPages: extras.ocr.ocrPages, ocrEngine: extras.ocr.engine } : {}),
    };
    const intel = compute_source_intel({
      text: extracted.text,
      meta,
      filename: claim.filename,
      mime: claim.mime,
      original: claim.data,
      ocrStatus: extras.ocr?.status ?? 'not_needed',
      ocrDetail: extras.ocr?.detail ?? null,
    });
    write_source_intel_in_tx(db, safeOwner, claim.sourceId, intel, now);
    const hasVersion = db.prepare('SELECT 1 FROM source_versions WHERE owner = ? AND source_id = ? AND revision = ?').get(safeOwner, claim.sourceId, record.revision);
    if (!hasVersion) {
      write_version_snapshot_in_tx(
        db, safeOwner, claim.sourceId,
        { revision: record.revision, filename: claim.filename, mime: claim.mime, bytes: claim.data.length, pageCount: extracted.pageCount },
        extracted,
        compute_version_diff(null, record.revision, null, extracted),
        now
      );
    }
    const detail = source_detail_in_tx(db, safeOwner, claim.sourceId);
    if (!detail) throw new Error('failed to read promoted source');
    return detail;
  });

// Promotes a planner task file into the shared library. Idempotent; concurrent promotions share one extraction.
export const import_task_file = async (owner: string, rawInput: TaskFileInput, options: IngestOptions = {}): Promise<SourceDetail> => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(rawInput.taskId) || !is_uuid(rawInput.fileId)) throw new WorkspaceError('not_found', 'task file not found');
  const input = { taskId: rawInput.taskId, fileId: rawInput.fileId };
  const now = options.now ?? Date.now();
  const claim = claim_task_file(safeOwner, input, now);
  if (claim.ready) {
    const existing = get_source_detail(safeOwner, claim.sourceId);
    if (!existing) throw new Error('failed to read promoted source');
    return existing;
  }
  const key = `${safeOwner}:${claim.sourceId}`;
  const running = inflight.get(key);
  if (running) return running;
  const task = (async () => {
    const rawExtracted = await run_extractor(options.extractor ?? default_source_extractor, { mime: claim.mime, data: claim.data, filename: claim.filename }, options.signal);
    const extracted = normalize_extracted(rawExtracted);
    return commit_task_file(safeOwner, claim, extracted, input, options.now ?? Date.now(), { meta: rawExtracted.meta, ocr: rawExtracted.ocr });
  })().finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
};

export const read_source_original = (owner: string, sourceId: UUID): { filename: string; mime: string | null; data: Buffer } | null =>
  with_workspace_db(db => {
    const safeOwner = assert_owner(owner);
    const source = require_owned_source(db, safeOwner, sourceId);
    if (!source.hasOriginal) return null;
    const row = db.prepare("SELECT filename, mime, original FROM library_sources WHERE owner = ? AND id = ? AND state <> 'deleted'")
      .get(safeOwner, sourceId);
    if (!row || !(row.original instanceof Uint8Array)) return null;
    return { filename: String(row.filename), mime: row.mime === null ? null : String(row.mime), data: Buffer.from(row.original) };
  });

// Source deletion is explicit and owner-wide: strips bytes, text, vectors, compatibility documents and active links, keeping a tombstone for provenance.
export const delete_source = (owner: string, sourceId: UUID, now = Date.now()): SourceDeletion =>
  with_workspace_db(db => with_workspace_tx(db, tx => {
    const safeOwner = assert_owner(owner);
    const record = get_source_record_in_tx(tx, safeOwner, sourceId, { includeDeleted: true });
    if (!record) throw new WorkspaceError('not_found', 'source not found');
    if (record.state === 'deleted') return { id: record.id, deleted: false, detachedChats: 0, removedNotebooks: 0 };
    const detachedChats = Number(tx.prepare('DELETE FROM chat_sources WHERE owner = ? AND source_id = ?').run(safeOwner, record.id).changes);
    const removedNotebooks = Number(tx.prepare('DELETE FROM notebook_sources WHERE owner = ? AND source_id = ?').run(safeOwner, record.id).changes);
    clear_source_expansion_rows_in_tx(tx, safeOwner, record.id);
    tx.prepare('DELETE FROM source_segments WHERE owner = ? AND source_id = ?').run(safeOwner, record.id);
    if (record.origin === 'legacy-chat') {
      tx.prepare('DELETE FROM embeddings WHERE document = ?').run(record.id);
      tx.prepare('DELETE FROM documents WHERE id = ?').run(record.id);
    }
    tx.prepare(
      "UPDATE library_sources SET state = 'deleted', original = NULL, bytes = 0, page_count = NULL, revision = revision + 1, updated = ? WHERE owner = ? AND id = ?"
    ).run(now, safeOwner, record.id);
    return { id: record.id, deleted: true, detachedChats, removedNotebooks };
  }));

export const parse_import_input = (raw: unknown): TaskFileInput => {
  const parsed = z.object({ taskId: z.string(), fileId: z.string() }).strict().safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid import request');
  if (!is_uuid(parsed.data.taskId) || !is_uuid(parsed.data.fileId)) throw new WorkspaceError('not_found', 'task file not found');
  return { taskId: parsed.data.taskId, fileId: parsed.data.fileId };
};

