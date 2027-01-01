import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { assert_owner, with_workspace_db } from './db.ts';
import { is_uuid, WorkspaceError, type UUID } from './contracts.ts';
import type { ExtractedSource } from './sources.ts';

export const ANNOTATION_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const;
export type AnnotationColor = (typeof ANNOTATION_COLORS)[number];
export type AnnotationKind = 'highlight' | 'note';

export type SourceAnnotation = {
  id: UUID;
  sourceId: UUID;
  kind: AnnotationKind;
  color: AnnotationColor;
  page: number | null;
  segment: number | null;
  startChar: number | null;
  endChar: number | null;
  quote: string;
  note: string;
  createdAt: number;
  updatedAt: number;
};

export type VersionDiff = {
  fromRevision: number | null;
  toRevision: number;
  addedChars: number;
  removedChars: number;
  addedSegments: number;
  removedSegments: number;
  changedSegments: number;
  summary: string;
  addedExcerpt: string | null;
  removedExcerpt: string | null;
};

export type SourceVersionSummary = {
  id: UUID;
  sourceId: UUID;
  revision: number;
  filename: string;
  mime: string | null;
  bytes: number;
  pageCount: number | null;
  diff: VersionDiff;
  charCount: number;
  segmentCount: number;
  textPreview: string;
  createdAt: number;
};

export type SourceVersionSnapshot = SourceVersionSummary & {
  segments: { segment: number; page: number | null; label: string | null; text: string }[];
  text: string;
};

const TEXT_LIMIT = 2000;
const NOTE_LIMIT = 4000;
const QUOTE_LIMIT = 4000;

const strip_control = (raw: string): string => raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

const require_live_source_in_tx = (tx: DatabaseSync, owner: string, sourceId: UUID, requireReady = false): {
  id: UUID; filename: string; mime: string | null; pageCount: number | null; revision: number; state: string;
} => {
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  const row = tx.prepare('SELECT id, filename, mime, page_count, revision, state FROM library_sources WHERE owner = ? AND id = ? AND state <> ?')
    .get(assert_owner(owner), sourceId, 'deleted');
  if (!row) throw new WorkspaceError('not_found', 'source not found');
  if (requireReady && String(row.state) !== 'ready') throw new WorkspaceError('not_found', 'source is not ready');
  return {
    id: String(row.id),
    filename: String(row.filename),
    mime: row.mime === null || row.mime === undefined ? null : String(row.mime),
    pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
    revision: Number(row.revision ?? 1),
    state: String(row.state),
  };
};

const map_annotation = (row: Record<string, unknown>): SourceAnnotation => ({
  id: String(row.id),
  sourceId: String(row.source_id),
  kind: String(row.kind) === 'note' ? 'note' : 'highlight',
  color: String(row.color) as AnnotationColor,
  page: row.page === null || row.page === undefined ? null : Number(row.page),
  segment: row.segment === null || row.segment === undefined ? null : Number(row.segment),
  startChar: row.start_char === null || row.start_char === undefined ? null : Number(row.start_char),
  endChar: row.end_char === null || row.end_char === undefined ? null : Number(row.end_char),
  quote: String(row.quote ?? ''),
  note: String(row.note ?? ''),
  createdAt: Number(row.created),
  updatedAt: Number(row.updated),
});

const parse_annotation_input = (
  tx: DatabaseSync,
  owner: string,
  sourceId: UUID,
  raw: unknown,
  existing?: SourceAnnotation
): {
  kind: AnnotationKind;
  color: AnnotationColor;
  page: number | null;
  segment: number | null;
  startChar: number | null;
  endChar: number | null;
  quote: string;
  note: string;
} => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid annotation');
  const record = raw as Record<string, unknown>;
  const kind: AnnotationKind = record.kind === 'note' ? 'note' : record.kind === 'highlight' || record.kind === undefined ? (existing?.kind ?? 'highlight') : (() => { throw new WorkspaceError('bad_request', 'invalid annotation kind'); })();
  const colorRaw = record.color ?? existing?.color ?? 'yellow';
  if (typeof colorRaw !== 'string' || !(ANNOTATION_COLORS as readonly string[]).includes(colorRaw)) {
    throw new WorkspaceError('bad_request', 'invalid highlight color');
  }
  const color = colorRaw as AnnotationColor;

  const pageRaw = record.page ?? existing?.page ?? null;
  const segmentRaw = record.segment ?? existing?.segment ?? null;
  const page = pageRaw === null || pageRaw === undefined ? null : Number(pageRaw);
  const segment = segmentRaw === null || segmentRaw === undefined ? null : Number(segmentRaw);
  if (page !== null && (!Number.isInteger(page) || page < 1)) throw new WorkspaceError('bad_request', 'invalid annotation page');
  if (segment !== null && (!Number.isInteger(segment) || segment < 1)) throw new WorkspaceError('bad_request', 'invalid annotation segment');
  if (page === null && segment === null) throw new WorkspaceError('bad_request', 'annotation requires a page or segment anchor');
  if (page !== null && segment !== null && page !== null && existing === undefined) {
    throw new WorkspaceError('bad_request', 'specify either page or segment, not both');
  }
  const source = require_live_source_in_tx(tx, owner, sourceId);
  if (page !== null && source.pageCount !== null && page > source.pageCount) throw new WorkspaceError('bad_request', 'annotation page exceeds source page count');

  let anchorText = '';
  if (page !== null) {
    const seg = tx.prepare('SELECT text FROM source_segments WHERE owner = ? AND source_id = ? AND page = ?').get(assert_owner(owner), sourceId, page);
    if (!seg) throw new WorkspaceError('bad_request', 'annotation page was not found in this source');
    anchorText = String(seg.text);
  } else if (segment !== null) {
    const seg = tx.prepare('SELECT text FROM source_segments WHERE owner = ? AND source_id = ? AND segment = ?').get(assert_owner(owner), sourceId, segment);
    if (!seg) throw new WorkspaceError('bad_request', 'annotation segment was not found in this source');
    anchorText = String(seg.text);
  }

  const startRaw = record.startChar ?? record.start ?? existing?.startChar ?? null;
  const endRaw = record.endChar ?? record.end ?? existing?.endChar ?? null;
  const startChar = startRaw === null || startRaw === undefined ? null : Number(startRaw);
  const endChar = endRaw === null || endRaw === undefined ? null : Number(endRaw);
  if (startChar !== null && (!Number.isInteger(startChar) || startChar < 0)) throw new WorkspaceError('bad_request', 'invalid annotation offset');
  if (endChar !== null && (!Number.isInteger(endChar) || endChar < 1)) throw new WorkspaceError('bad_request', 'invalid annotation offset');
  if ((startChar === null) !== (endChar === null)) throw new WorkspaceError('bad_request', 'startChar and endChar must be provided together');
  if (startChar !== null && endChar !== null) {
    if (endChar <= startChar) throw new WorkspaceError('bad_request', 'annotation end offset must be greater than start');
    if (anchorText && endChar > anchorText.length) throw new WorkspaceError('bad_request', 'annotation offsets exceed anchored text length');
  }

  const quote = strip_control(String(record.quote ?? existing?.quote ?? '')).slice(0, QUOTE_LIMIT);
  const note = strip_control(String(record.note ?? existing?.note ?? '')).slice(0, NOTE_LIMIT);
  if (kind === 'note' && !note && !quote) throw new WorkspaceError('bad_request', 'a note annotation needs a note or quote');
  if (kind === 'highlight' && !quote && startChar === null && !note) throw new WorkspaceError('bad_request', 'a highlight needs a quote, offsets, or a note');
  return { kind, color, page, segment, startChar, endChar, quote, note };
};

export const list_annotations = (owner: string, sourceId: UUID): SourceAnnotation[] => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    return tx.prepare(
      `SELECT id, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated
       FROM source_annotations WHERE owner = ? AND source_id = ?
       ORDER BY COALESCE(page, 0) ASC, COALESCE(segment, 0) ASC, COALESCE(start_char, 0) ASC, created ASC, id ASC`
    ).all(safeOwner, sourceId).map(map_annotation);
  });
};

export const create_annotation = (owner: string, sourceId: UUID, raw: unknown, now = Date.now()): SourceAnnotation => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    const input = parse_annotation_input(tx, safeOwner, sourceId, raw);
    const id = randomUUID();
    tx.prepare(
      `INSERT INTO source_annotations (id, owner, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, safeOwner, sourceId, input.kind, input.color, input.page, input.segment, input.startChar, input.endChar, input.quote, input.note, now, now);
    const row = tx.prepare('SELECT id, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated FROM source_annotations WHERE owner = ? AND id = ?').get(safeOwner, id);
    if (!row) throw new Error('failed to read created annotation');
    return map_annotation(row);
  });
};

export const update_annotation = (owner: string, sourceId: UUID, annotationId: UUID, raw: unknown, now = Date.now()): SourceAnnotation => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(annotationId)) throw new WorkspaceError('not_found', 'annotation not found');
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    const existingRow = tx.prepare(
      'SELECT id, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated FROM source_annotations WHERE owner = ? AND source_id = ? AND id = ?'
    ).get(safeOwner, sourceId, annotationId);
    if (!existingRow) throw new WorkspaceError('not_found', 'annotation not found');
    const existing = map_annotation(existingRow);
    const input = parse_annotation_input(tx, safeOwner, sourceId, raw, existing);
    tx.prepare(
      `UPDATE source_annotations SET kind = ?, color = ?, page = ?, segment = ?, start_char = ?, end_char = ?, quote = ?, note = ?, updated = ?
       WHERE owner = ? AND source_id = ? AND id = ?`
    ).run(input.kind, input.color, input.page, input.segment, input.startChar, input.endChar, input.quote, input.note, now, safeOwner, sourceId, annotationId);
    const row = tx.prepare('SELECT id, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated FROM source_annotations WHERE owner = ? AND id = ?').get(safeOwner, annotationId);
    if (!row) throw new Error('failed to read updated annotation');
    return map_annotation(row);
  });
};

export const delete_annotation = (owner: string, sourceId: UUID, annotationId: UUID): { id: UUID; deleted: boolean } => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(annotationId)) throw new WorkspaceError('not_found', 'annotation not found');
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    const changes = Number(tx.prepare('DELETE FROM source_annotations WHERE owner = ? AND source_id = ? AND id = ?').run(safeOwner, sourceId, annotationId).changes);
    if (!changes) throw new WorkspaceError('not_found', 'annotation not found');
    return { id: annotationId, deleted: true };
  });
};

export const export_annotations_markdown = (owner: string, sourceId: UUID): { filename: string; markdown: string } => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  return with_workspace_db(tx => {
    const source = require_live_source_in_tx(tx, safeOwner, sourceId);
    const annotations = tx.prepare(
      `SELECT id, source_id, kind, color, page, segment, start_char, end_char, quote, note, created, updated
       FROM source_annotations WHERE owner = ? AND source_id = ? ORDER BY COALESCE(page, 0), COALESCE(segment, 0), COALESCE(start_char, 0), created`
    ).all(safeOwner, sourceId).map(map_annotation);
    const lines = [`# Notes for ${source.filename}`, '', `Revision ${source.revision} · ${annotations.length} annotation${annotations.length === 1 ? '' : 's'}`, ''];
    for (const annotation of annotations) {
      const anchor = annotation.page !== null
        ? `Page ${annotation.page}${annotation.startChar !== null && annotation.endChar !== null ? ` · offsets ${annotation.startChar}–${annotation.endChar}` : ''}`
        : `Segment ${annotation.segment}${annotation.startChar !== null && annotation.endChar !== null ? ` · offsets ${annotation.startChar}–${annotation.endChar}` : ''}`;
      lines.push(`## ${anchor} · ${annotation.kind} (${annotation.color})`);
      if (annotation.quote) lines.push('', `> ${annotation.quote.split('\n').join('\n> ')}`);
      if (annotation.note) lines.push('', annotation.note);
      lines.push('');
    }
    return { filename: `${source.filename.replace(/\.[^.]+$/, '') || 'source'}-annotations.md`, markdown: lines.join('\n').trim() + '\n' };
  });
};

const split_lines = (text: string): string[] => text.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim()).filter(Boolean);

export const compute_version_diff = (
  fromRevision: number | null,
  toRevision: number,
  oldExtracted: ExtractedSource | null,
  newExtracted: ExtractedSource
): VersionDiff => {
  if (!oldExtracted) {
    const addedChars = newExtracted.text.length;
    return {
      fromRevision: null,
      toRevision,
      addedChars,
      removedChars: 0,
      addedSegments: newExtracted.segments.length,
      removedSegments: 0,
      changedSegments: 0,
      summary: `Initial version: ${newExtracted.segments.length} segment${newExtracted.segments.length === 1 ? '' : 's'}, ${addedChars.toLocaleString()} characters.`,
      addedExcerpt: newExtracted.text.slice(0, 240).trim() || null,
      removedExcerpt: null,
    };
  }
  const oldLines = split_lines(oldExtracted.text);
  const newLines = split_lines(newExtracted.text);
  const oldCounts = new Map<string, number>();
  for (const line of oldLines) oldCounts.set(line, (oldCounts.get(line) ?? 0) + 1);
  const newCounts = new Map<string, number>();
  for (const line of newLines) newCounts.set(line, (newCounts.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of newLines) {
    const remaining = oldCounts.get(line) ?? 0;
    if (remaining > 0) oldCounts.set(line, remaining - 1);
    else added.push(line);
  }
  const removed: string[] = [];
  for (const line of oldLines) {
    const remaining = newCounts.get(line) ?? 0;
    if (remaining > 0) newCounts.set(line, remaining - 1);
    else removed.push(line);
  }
  const oldBySeg = new Map(oldExtracted.segments.map(seg => [seg.segment, seg.text]));
  let changedSegments = 0;
  let addedSegments = 0;
  let removedSegments = 0;
  for (const seg of newExtracted.segments) {
    const previous = oldBySeg.get(seg.segment);
    if (previous === undefined) addedSegments++;
    else if (previous !== seg.text) changedSegments++;
    oldBySeg.delete(seg.segment);
  }
  removedSegments = oldBySeg.size;
  const addedChars = added.reduce((sum, line) => sum + line.length + 1, 0);
  const removedChars = removed.reduce((sum, line) => sum + line.length + 1, 0);
  const parts = [
    `v${fromRevision ?? 0} → v${toRevision}`,
    `+${addedChars.toLocaleString()} chars`,
    `−${removedChars.toLocaleString()} chars`,
    `${changedSegments} segment${changedSegments === 1 ? '' : 's'} changed`,
    addedSegments ? `${addedSegments} added` : '',
    removedSegments ? `${removedSegments} removed` : '',
  ].filter(Boolean);
  return {
    fromRevision,
    toRevision,
    addedChars,
    removedChars,
    addedSegments,
    removedSegments,
    changedSegments,
    summary: added.length || removed.length || changedSegments ? parts.join(' · ') : 'No textual changes detected in this revision.',
    addedExcerpt: added.slice(0, 2).join(' ').slice(0, 240).trim() || null,
    removedExcerpt: removed.slice(0, 2).join(' ').slice(0, 240).trim() || null,
  };
};

const MAX_VERSIONS_PER_SOURCE = 20;

export const write_version_snapshot_in_tx = (
  tx: DatabaseSync,
  owner: string,
  sourceId: UUID,
  record: { revision: number; filename: string; mime: string | null; bytes: number; pageCount: number | null },
  extracted: ExtractedSource,
  diff: VersionDiff,
  now = Date.now()
): void => {
  const safeOwner = assert_owner(owner);
  const segments = extracted.segments.map(seg => ({ segment: seg.segment, page: seg.page, label: seg.label, text: seg.text }));
  tx.prepare(
    `INSERT INTO source_versions (id, owner, source_id, revision, filename, mime, bytes, page_count, segments_json, diff_json, created)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner, source_id, revision) DO UPDATE SET
       filename = excluded.filename, mime = excluded.mime, bytes = excluded.bytes, page_count = excluded.page_count,
       segments_json = excluded.segments_json, diff_json = excluded.diff_json, created = excluded.created`
  ).run(
    randomUUID(), safeOwner, sourceId, record.revision, record.filename, record.mime, record.bytes, record.pageCount,
    JSON.stringify(segments), JSON.stringify(diff), now
  );
  const stale = tx.prepare(
    `SELECT id FROM source_versions WHERE owner = ? AND source_id = ? ORDER BY revision DESC LIMIT -1 OFFSET ?`
  ).all(safeOwner, sourceId, MAX_VERSIONS_PER_SOURCE).map(row => String(row.id));
  for (const id of stale) tx.prepare('DELETE FROM source_versions WHERE owner = ? AND id = ?').run(safeOwner, id);
};

const parse_segments_json = (raw: unknown): { segment: number; page: number | null; label: string | null; text: string }[] => {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(item => item && typeof item === 'object').map(item => ({
      segment: Number(item.segment) || 1,
      page: item.page === null || item.page === undefined ? null : Number(item.page),
      label: item.label === null || item.label === undefined ? null : String(item.label),
      text: String(item.text ?? ''),
    }));
  } catch { return []; }
};

const parse_diff_json = (raw: unknown, revision: number): VersionDiff => {
  if (typeof raw !== 'string') {
    return { fromRevision: null, toRevision: revision, addedChars: 0, removedChars: 0, addedSegments: 0, removedSegments: 0, changedSegments: 0, summary: '', addedExcerpt: null, removedExcerpt: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<VersionDiff>;
    return {
      fromRevision: parsed.fromRevision === null || parsed.fromRevision === undefined ? null : Number(parsed.fromRevision),
      toRevision: Number(parsed.toRevision ?? revision),
      addedChars: Number(parsed.addedChars ?? 0),
      removedChars: Number(parsed.removedChars ?? 0),
      addedSegments: Number(parsed.addedSegments ?? 0),
      removedSegments: Number(parsed.removedSegments ?? 0),
      changedSegments: Number(parsed.changedSegments ?? 0),
      summary: String(parsed.summary ?? ''),
      addedExcerpt: typeof parsed.addedExcerpt === 'string' ? parsed.addedExcerpt : null,
      removedExcerpt: typeof parsed.removedExcerpt === 'string' ? parsed.removedExcerpt : null,
    };
  } catch {
    return { fromRevision: null, toRevision: revision, addedChars: 0, removedChars: 0, addedSegments: 0, removedSegments: 0, changedSegments: 0, summary: '', addedExcerpt: null, removedExcerpt: null };
  }
};

const map_version = (row: Record<string, unknown>, includeSegments: boolean): SourceVersionSnapshot | SourceVersionSummary => {
  const segments = parse_segments_json(row.segments_json);
  const text = segments.map(segment => segment.text).join('\n\n');
  const summary: SourceVersionSummary = {
    id: String(row.id),
    sourceId: String(row.source_id),
    revision: Number(row.revision),
    filename: String(row.filename),
    mime: row.mime === null || row.mime === undefined ? null : String(row.mime),
    bytes: Number(row.bytes ?? 0),
    pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
    diff: parse_diff_json(row.diff_json, Number(row.revision)),
    charCount: text.length,
    segmentCount: segments.length,
    textPreview: text.slice(0, 700),
    createdAt: Number(row.created),
  };
  if (!includeSegments) return summary;
  return { ...summary, segments, text };
};

export const list_source_versions = (owner: string, sourceId: UUID): SourceVersionSummary[] => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    return tx.prepare(
      `SELECT id, source_id, revision, filename, mime, bytes, page_count, segments_json, diff_json, created
       FROM source_versions WHERE owner = ? AND source_id = ? ORDER BY revision DESC`
    ).all(safeOwner, sourceId).map(row => map_version(row, false) as SourceVersionSummary);
  });
};

export const get_source_version = (owner: string, sourceId: UUID, revision: number): SourceVersionSnapshot => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source not found');
  if (!Number.isInteger(revision) || revision < 1) throw new WorkspaceError('bad_request', 'invalid revision');
  return with_workspace_db(tx => {
    require_live_source_in_tx(tx, safeOwner, sourceId);
    const row = tx.prepare(
      `SELECT id, source_id, revision, filename, mime, bytes, page_count, segments_json, diff_json, created
       FROM source_versions WHERE owner = ? AND source_id = ? AND revision = ?`
    ).get(safeOwner, sourceId, revision);
    if (!row) throw new WorkspaceError('not_found', 'source version not found');
    return map_version(row, true) as SourceVersionSnapshot;
  });
};

// Called inside an existing transaction to remove derived text-bearing intelligence on deletion.
export const clear_source_expansion_rows_in_tx = (tx: DatabaseSync, owner: string, sourceId: UUID): void => {
  const safeOwner = assert_owner(owner);
  tx.prepare('DELETE FROM source_annotations WHERE owner = ? AND source_id = ?').run(safeOwner, sourceId);
  tx.prepare('DELETE FROM source_versions WHERE owner = ? AND source_id = ?').run(safeOwner, sourceId);
  tx.prepare('DELETE FROM source_tags WHERE owner = ? AND source_id = ?').run(safeOwner, sourceId);
  tx.prepare('DELETE FROM source_intel WHERE owner = ? AND source_id = ?').run(safeOwner, sourceId);
};

export { TEXT_LIMIT };
