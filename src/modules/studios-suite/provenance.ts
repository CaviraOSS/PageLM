import { assert_owner, require_owned_notebook, with_workspace_db } from '../workspace/db.ts';
import { is_uuid, WorkspaceError } from '../workspace/contracts.ts';
import type { Notebook } from '../workspace/contracts.ts';
import { token_set } from './content.ts';

export type material_segment = { segment: number; page: number | null; label: string | null; text: string };

export type material_source = {
  id: string;
  filename: string;
  revision: number;
  pageCount: number | null;
  state: string;
  notebookId: string | null;
  segments: material_segment[];
  text: string;
  charCount: number;
};

export type material_notebook = {
  id: string;
  title: string;
  subject: string;
  sources: material_source[];
  text: string;
};

export type source_reference = { sourceId: string; filename: string; revision: number; pageCount: number | null; excerpt: string };

const MAX_SOURCES = 24;
const MAX_SEGMENTS_PER_SOURCE = 260;
const MAX_TEXT_PER_SOURCE = 120000;

const read_segments = (owner: string, sourceId: string, limit = MAX_SEGMENTS_PER_SOURCE): material_segment[] =>
  with_workspace_db(db => db.prepare(
    'SELECT segment, page, label, text FROM source_segments WHERE owner = ? AND source_id = ? ORDER BY segment ASC LIMIT ?'
  ).all(owner, sourceId, limit).map(row => ({
    segment: Number(row.segment),
    page: row.page === null || row.page === undefined ? null : Number(row.page),
    label: row.label === null || row.label === undefined ? null : String(row.label),
    text: String(row.text ?? ''),
  })));

const compose_text = (segments: material_segment[]): string => {
  let total = 0;
  const parts: string[] = [];
  for (const segment of segments) {
    const text = segment.text.trim();
    if (!text) continue;
    if (total + text.length > MAX_TEXT_PER_SOURCE) {
      const remaining = MAX_TEXT_PER_SOURCE - total;
      if (remaining > 200) parts.push(text.slice(0, remaining));
      break;
    }
    parts.push(text);
    total += text.length + 2;
  }
  return parts.join('\n\n');
};

export const load_source_material = (
  owner: string,
  sourceIds: readonly string[],
  notebookId?: string
): material_source[] => {
  const safeOwner = assert_owner(owner);
  const unique: string[] = [];
  for (const raw of sourceIds) {
    if (typeof raw !== 'string' || !is_uuid(raw) || unique.includes(raw)) continue;
    unique.push(raw);
    if (unique.length >= MAX_SOURCES) break;
  }
  if (!unique.length) return [];
  return with_workspace_db(db => {
    if (notebookId !== undefined) require_owned_notebook(db, safeOwner, notebookId);
    const sources: material_source[] = [];
    for (const sourceId of unique) {
      const row = db.prepare(
        'SELECT id, filename, revision, page_count, state FROM library_sources WHERE owner = ? AND id = ? AND state <> ?'
      ).get(safeOwner, sourceId, 'deleted');
      if (!row) throw new WorkspaceError('not_found', 'source not found');
      if (notebookId !== undefined) {
        const linked = db.prepare(
          'SELECT 1 FROM notebook_sources WHERE owner = ? AND notebook_id = ? AND source_id = ?'
        ).get(safeOwner, notebookId, sourceId);
        if (!linked) throw new WorkspaceError('not_found', 'source is not linked to this notebook');
      }
      const segments = read_segments(safeOwner, sourceId);
      const text = compose_text(segments);
      sources.push({
        id: String(row.id),
        filename: String(row.filename),
        revision: Number(row.revision ?? 1),
        pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
        state: String(row.state),
        notebookId: notebookId ?? null,
        segments,
        text,
        charCount: text.length,
      });
    }
    return sources;
  });
};

export const load_notebook_material = (
  owner: string,
  notebookId: string,
  options: { sourceIds?: readonly string[]; limit?: number } = {}
): material_notebook => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
  return with_workspace_db(db => {
    const notebook = require_owned_notebook(db, safeOwner, notebookId);
    const rows = db.prepare(
      `SELECT s.id AS id, s.filename AS filename, s.revision AS revision, s.page_count AS page_count, s.state AS state
       FROM notebook_sources ns
       JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
       WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state <> 'deleted'
       ORDER BY ns.added ASC, s.id ASC LIMIT ?`
    ).all(safeOwner, notebookId, Math.min(MAX_SOURCES, Math.max(1, options.limit ?? MAX_SOURCES)));
    const requested = options.sourceIds?.filter(id => typeof id === 'string' && is_uuid(id));
    const sources: material_source[] = [];
    for (const row of rows) {
      if (requested?.length && !requested.includes(String(row.id))) continue;
      const sourceId = String(row.id);
      const segments = read_segments(safeOwner, sourceId);
      const text = compose_text(segments);
      sources.push({
        id: sourceId,
        filename: String(row.filename),
        revision: Number(row.revision ?? 1),
        pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
        state: String(row.state),
        notebookId,
        segments,
        text,
        charCount: text.length,
      });
    }
    return {
      id: notebook.id,
      title: notebook.title,
      subject: notebook.subject || 'General',
      sources,
      text: sources.map(source => source.text).join('\n\n'),
    };
  });
};

export const list_owned_notebooks = (owner: string): Notebook[] => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(db => db.prepare(
    'SELECT id, title, subject, is_default, created, updated, archived FROM notebooks WHERE owner = ? ORDER BY archived IS NOT NULL, updated DESC LIMIT 80'
  ).all(safeOwner).map(row => ({
    id: String(row.id),
    title: String(row.title),
    subject: String(row.subject || 'General'),
    isDefault: Number(row.is_default) === 1,
    createdAt: Number(row.created),
    updatedAt: Number(row.updated),
    archivedAt: row.archived === null || row.archived === undefined ? null : Number(row.archived),
  })));
};

export const get_source_reference = (owner: string, sourceId: string): source_reference | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;
  return with_workspace_db(db => {
    const row = db.prepare(
      'SELECT id, filename, revision, page_count, state FROM library_sources WHERE owner = ? AND id = ? AND state <> ?'
    ).get(safeOwner, sourceId, 'deleted');
    if (!row) return null;
    const segments = read_segments(safeOwner, sourceId, 6);
    return {
      sourceId: String(row.id),
      filename: String(row.filename),
      revision: Number(row.revision ?? 1),
      pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
      excerpt: segments.map(segment => segment.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 280),
    };
  });
};

export const source_snapshot_for_sync = (owner: string, sourceId: string): (material_source & { contentKey: string }) | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;
  return with_workspace_db(db => {
    const row = db.prepare(
      'SELECT id, filename, revision, page_count, state FROM library_sources WHERE owner = ? AND id = ? AND state <> ?'
    ).get(safeOwner, sourceId, 'deleted');
    if (!row) return null;
    const segments = read_segments(safeOwner, sourceId);
    const text = compose_text(segments);
    const tokens = [...token_set(text)].sort();
    return {
      id: String(row.id),
      filename: String(row.filename),
      revision: Number(row.revision ?? 1),
      pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
      state: String(row.state),
      notebookId: null,
      segments,
      text,
      charCount: text.length,
      contentKey: `${Number(row.revision ?? 1)}:${text.length}:${tokens.length}`,
    };
  });
};

export const list_owned_sources_for_atlas = (owner: string) =>
  with_workspace_db(db => db.prepare(
    `SELECT s.id AS id, s.filename AS filename, s.revision AS revision, ns.notebook_id AS notebook_id
     FROM library_sources s
     LEFT JOIN notebook_sources ns ON ns.owner = s.owner AND ns.source_id = s.id
     WHERE s.owner = ? AND s.state <> 'deleted' ORDER BY s.updated DESC LIMIT 200`
  ).all(owner));

export const source_text_preview = (owner: string, sourceId: string, maxChars = 400): string => {
  const segments = read_segments(owner, sourceId, 8);
  return segments.map(segment => segment.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, maxChars);
};

export const source_search = (owner: string, sourceId: string, query: string, limit = 6): { segment: number; page: number | null; excerpt: string }[] => {
  const wanted = token_set(query);
  if (!wanted.size) return [];
  const segments = read_segments(owner, sourceId, 400);
  const scored = segments.map(segment => {
    const tokens = token_set(segment.text);
    let overlap = 0;
    for (const token of wanted) if (tokens.has(token)) overlap++;
    return { segment, overlap };
  }).filter(item => item.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.segment.segment - b.segment.segment)
    .slice(0, limit);
  return scored.map(item => ({
    segment: item.segment.segment,
    page: item.segment.page,
    excerpt: item.segment.text.replace(/\s+/g, ' ').trim().slice(0, 320),
  }));
};
