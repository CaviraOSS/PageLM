import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  assert_owner,
  count_active_chats_using_source,
  cursor_where_desc_asc,
  ensure_default_notebook,
  ensure_default_notebook_in_tx,
  get_owned_notebook,
  get_owned_notebook_source,
  link_source_to_notebook_in_tx,
  map_notebook_row,
  map_notebook_source_row,
  move_chat_notebook_in_tx,
  require_owned_notebook,
  with_workspace_db,
  with_workspace_tx,
} from './db.ts';
import {
  create_notebook_input_schema,
  encode_list_cursor,
  is_uuid,
  patch_notebook_input_schema,
  put_notebook_source_input_schema,
  WORKSPACE_LIMITS,
  WorkspaceError,
  type ListCursor,
  type Notebook,
  type NotebookSource,
  type UUID,
} from './contracts.ts';
import type { OwnedChatRow } from './db.ts';

export type NotebookCounts = { chats: number; sources: number };
export type NotebookListItem = Notebook & NotebookCounts;
export type NotebookDetail = { notebook: Notebook } & NotebookCounts;
export type NotebookListQuery = { includeArchived?: boolean; cursor?: ListCursor | null; limit?: number };
export type NotebookListPage = { items: NotebookListItem[]; nextCursor: string | null };
export type NotebookChat = OwnedChatRow & { sourceIds: UUID[] };
export type NotebookChatPage = { notebook: Notebook; items: NotebookChat[]; nextCursor: string | null };
export type NotebookSourcePage = { notebook: Notebook; items: NotebookSource[]; nextCursor: string | null };
export type MoveResult = { chatId: string; notebookId: UUID; moved: boolean };

const NOTEBOOK_COLUMNS = 'id, title, subject, is_default, created, updated, archived';
const bounded_limit = (limit?: number) =>
  Math.max(1, Math.min(WORKSPACE_LIMITS.LIST_LIMIT_MAX, Math.floor(limit ?? WORKSPACE_LIMITS.LIST_LIMIT_DEFAULT)));

const counts_sql = (alias: string) => `(SELECT COUNT(*) FROM notebook_chats nc WHERE nc.owner = ${alias}.owner AND nc.notebook_id = ${alias}.id) AS chats,
  (SELECT COUNT(*) FROM notebook_sources ns WHERE ns.owner = ${alias}.owner AND ns.notebook_id = ${alias}.id) AS sources`;

const map_list_item = (row: Record<string, unknown>): NotebookListItem => ({
  ...map_notebook_row(row),
  chats: Number(row.chats ?? 0),
  sources: Number(row.sources ?? 0),
});

export const notebook_detail_in_tx = (db: DatabaseSync, owner: string, notebookId: UUID): NotebookDetail | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(notebookId)) return null;
  const row = db.prepare(
    `SELECT ${NOTEBOOK_COLUMNS}, ${counts_sql('n')} FROM notebooks n WHERE n.owner = ? AND n.id = ?`
  ).get(safeOwner, notebookId);
  return row ? { notebook: map_notebook_row(row), chats: Number(row.chats ?? 0), sources: Number(row.sources ?? 0) } : null;
};

export const list_notebooks = (owner: string, query: NotebookListQuery = {}): NotebookListPage => {
  const safeOwner = assert_owner(owner);
  const limit = bounded_limit(query.limit);
  const includeArchived = query.includeArchived === true;
  return with_workspace_db(db => {
    ensure_default_notebook(db, safeOwner);
    const cursor = query.cursor ?? null;
    const where = cursor_where_desc_asc(cursor, 'updated', 'id');
    const rows = db.prepare(
      `SELECT n.id AS id, n.title AS title, n.subject AS subject, n.is_default AS is_default, n.created AS created, n.updated AS updated, n.archived AS archived,
            ${counts_sql('n')}
     FROM notebooks n WHERE n.owner = ? ${includeArchived ? '' : 'AND n.archived IS NULL'} ${where.sql.replace(/\bupdated\b|\bid\b/g, m => `n.${m}`)}
     ORDER BY n.updated DESC, n.id ASC LIMIT ?`
    ).all(safeOwner, ...where.params, limit + 1);
    const items = rows.slice(0, limit).map(map_list_item);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > limit && last ? encode_list_cursor({ updated: last.updatedAt, id: last.id }) : null,
    };
  });
};

export const get_notebook = (owner: string, notebookId: UUID): Notebook | null =>
  with_workspace_db(db => get_owned_notebook(db, owner, notebookId));

export const get_notebook_detail = (owner: string, notebookId: UUID): NotebookDetail | null =>
  with_workspace_db(db => notebook_detail_in_tx(db, owner, notebookId));

export const create_notebook = (owner: string, raw: unknown, now = Date.now()): NotebookDetail => {
  const safeOwner = assert_owner(owner);
  const parsed = create_notebook_input_schema.safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', parsed.error.issues[0]?.message || 'invalid notebook');
  const id = randomUUID();
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    ensure_default_notebook_in_tx(tx, safeOwner, now);
    tx.prepare(
      `INSERT INTO notebooks (id, owner, title, subject, is_default, created, updated, archived)
       VALUES (?, ?, ?, ?, 0, ?, ?, NULL)`
    ).run(id, safeOwner, parsed.data.title, parsed.data.subject, now, now);
    const detail = notebook_detail_in_tx(tx, safeOwner, id);
    if (!detail) throw new Error('failed to read created notebook');
    return detail;
  }));
};

// Archived notebooks are read-only until restored; the default notebook cannot be archived.
export const update_notebook = (
  owner: string,
  notebookId: UUID,
  raw: unknown,
  options: { now?: number; isChatBusy?: (chatId: string) => boolean } = {}
): NotebookDetail => {
  const safeOwner = assert_owner(owner);
  const parsed = patch_notebook_input_schema.safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', parsed.error.issues[0]?.message || 'invalid notebook update');
  const change = parsed.data;
  const now = options.now ?? Date.now();
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    const current = require_owned_notebook(tx, safeOwner, notebookId);
    const archiving = change.archived === true && current.archivedAt === null;
    if (archiving && current.isDefault) throw new WorkspaceError('default_notebook_locked', 'the default notebook cannot be archived');
    if (current.archivedAt !== null && (change.title !== undefined || change.subject !== undefined)) {
      throw new WorkspaceError('notebook_archived', 'notebook is archived and read-only');
    }
    if (archiving && options.isChatBusy) {
      const busy = tx.prepare('SELECT chat_id FROM notebook_chats WHERE owner = ? AND notebook_id = ?').all(safeOwner, notebookId)
        .map(row => String(row.chat_id)).find(chatId => options.isChatBusy?.(chatId));
      if (busy) throw new WorkspaceError('busy', 'a chat in this notebook is still streaming');
    }
    const sets: string[] = [];
    const params: (number | string | null)[] = [];
    if (change.title !== undefined && change.title !== current.title) { sets.push('title = ?'); params.push(change.title); }
    if (change.subject !== undefined && change.subject !== current.subject) { sets.push('subject = ?'); params.push(change.subject); }
    if (archiving) { sets.push('archived = ?'); params.push(now); }
    if (change.archived === false && current.archivedAt !== null) { sets.push('archived = NULL'); }
    if (sets.length) {
      sets.push('updated = ?');
      params.push(now, safeOwner, notebookId);
      tx.prepare(`UPDATE notebooks SET ${sets.join(', ')} WHERE owner = ? AND id = ?`).run(...params);
    }
    const detail = notebook_detail_in_tx(tx, safeOwner, notebookId);
    if (!detail) throw new Error('failed to read updated notebook');
    return detail;
  }));
};

export const list_notebook_chats = (
  owner: string,
  notebookId: UUID,
  query: { cursor?: ListCursor | null; limit?: number } = {}
): NotebookChatPage => {
  const safeOwner = assert_owner(owner);
  const limit = bounded_limit(query.limit);
  return with_workspace_db(db => {
    const notebook = require_owned_notebook(db, safeOwner, notebookId);
    const cursor = query.cursor ?? null;
    const where = cursor_where_desc_asc(cursor, 'c.at', 'c.id');
    const rows = db.prepare(
      `SELECT c.id AS id, c.title AS title, c.at AS at, nc.notebook_id AS notebook_id,
        (SELECT COUNT(*) FROM chat_sources cs WHERE cs.owner = nc.owner AND cs.chat_id = c.id) AS source_count
       FROM notebook_chats nc
       JOIN chats c ON c.owner = nc.owner AND c.id = nc.chat_id
       WHERE nc.owner = ? AND nc.notebook_id = ? ${where.sql}
       ORDER BY c.at DESC, c.id ASC LIMIT ?`
    ).all(safeOwner, notebookId, ...where.params, limit + 1);
    const items = rows.slice(0, limit).map(row => {
      const sourceIds = db.prepare(
        `SELECT cs.source_id AS source_id FROM chat_sources cs
         JOIN library_sources s ON s.owner = cs.owner AND s.id = cs.source_id
         WHERE cs.owner = ? AND cs.chat_id = ? AND s.state <> 'deleted' ORDER BY cs.source_id`
      ).all(safeOwner, String(row.id)).map(item => String(item.source_id));
      return {
        id: String(row.id),
        title: String(row.title),
        at: Number(row.at),
        notebookId: String(row.notebook_id),
        sourceIds,
      };
    });
    const last = items.at(-1);
    return {
      notebook,
      items,
      nextCursor: rows.length > limit && last ? encode_list_cursor({ updated: last.at, id: last.id as UUID }) : null,
    };
  });
};

// Moving requires an owned, active destination and every active chat source linked there; no implicit copies.
export const move_chat = (
  owner: string,
  notebookId: UUID,
  chatId: string,
  options: { isBusy?: (chatId: string) => boolean } = {}
): MoveResult => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(chatId)) throw new WorkspaceError('not_found', 'chat not found');
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    const target = require_owned_notebook(tx, safeOwner, notebookId, { requireActive: true });
    const current = tx.prepare('SELECT notebook_id FROM notebook_chats WHERE owner = ? AND chat_id = ?').get(safeOwner, chatId);
    if (!current) {
      const chat = tx.prepare('SELECT 1 FROM chats WHERE owner = ? AND id = ?').get(safeOwner, chatId);
      if (!chat) throw new WorkspaceError('not_found', 'chat not found');
    }
    if (current && String(current.notebook_id) === target.id) {
      return { chatId, notebookId: target.id, moved: false };
    }
    if (options.isBusy?.(chatId)) throw new WorkspaceError('busy', 'chat is still streaming');
    move_chat_notebook_in_tx(tx, safeOwner, chatId, target.id);
    return { chatId, notebookId: target.id, moved: true };
  }));
};

export const list_notebook_sources = (
  owner: string,
  notebookId: UUID,
  query: { cursor?: ListCursor | null; limit?: number } = {}
): NotebookSourcePage => {
  const safeOwner = assert_owner(owner);
  const limit = bounded_limit(query.limit);
  return with_workspace_db(db => {
    const notebook = require_owned_notebook(db, safeOwner, notebookId);
    const cursor = query.cursor ?? null;
    const cursorSql = cursor ? 'AND (ns.added > ? OR (ns.added = ? AND ns.source_id > ?))' : '';
    const cursorParams = cursor ? [cursor.updated, cursor.updated, cursor.id] : [];
    const rows = db.prepare(
      `SELECT s.id AS id, s.filename AS filename, s.mime AS mime, s.origin AS origin, s.state AS state, s.bytes AS bytes,
              s.page_count AS page_count, s.revision AS revision,
              CASE WHEN s.original IS NOT NULL THEN 1 ELSE 0 END AS has_original,
              ns.instructions AS instructions, ns.instructions_rev AS instructions_rev, ns.added AS added
       FROM notebook_sources ns
       JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
       WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state <> 'deleted' ${cursorSql}
       ORDER BY ns.added ASC, ns.source_id ASC LIMIT ?`
    ).all(safeOwner, notebookId, ...cursorParams, limit + 1);
    const items = rows.slice(0, limit).map(map_notebook_source_row);
    const last = rows.slice(0, limit).at(-1);
    return {
      notebook,
      items,
      nextCursor: rows.length > limit && last ? encode_list_cursor({ updated: Number(last.added), id: String(last.id) as UUID }) : null,
    };
  });
};

// PUT links a source to an active notebook and optionally edits its notebook-scoped instructions (bounded, owner-only guidance).
export const put_notebook_source = (
  owner: string,
  notebookId: UUID,
  sourceId: UUID,
  raw: unknown,
  now = Date.now()
): NotebookSource => {
  const safeOwner = assert_owner(owner);
  const parsed = put_notebook_source_input_schema.safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', parsed.error.issues[0]?.message || 'invalid source instructions');
  const { instructions, instructionsRev } = parsed.data;
  if (instructionsRev !== undefined && instructions === undefined) {
    throw new WorkspaceError('bad_request', 'instructionsRev requires instructions');
  }
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    require_owned_notebook(tx, safeOwner, notebookId, { requireActive: true });
    const existing = get_owned_notebook_source(tx, safeOwner, notebookId, sourceId);
    if (existing && instructionsRev !== undefined && instructionsRev !== existing.instructionsRev) {
      throw new WorkspaceError('stale_revision', 'source instructions were changed by another request');
    }
    if (!existing && instructionsRev !== undefined) throw new WorkspaceError('not_found', 'source is not linked to this notebook');
    const trimmed = instructions?.trim() ?? (existing ? existing.instructions : '');
    return link_source_to_notebook_in_tx(tx, safeOwner, notebookId, sourceId, { instructions: trimmed, now });
  }));
};

// Unlink only removes the notebook relationship. Chats in this notebook that use the source block it with 409.
export const unlink_notebook_source = (
  owner: string,
  notebookId: UUID,
  sourceId: UUID
): { unlinked: boolean; notebookId: UUID; sourceId: UUID } => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    require_owned_notebook(tx, safeOwner, notebookId, { requireActive: true });
    const linked = get_owned_notebook_source(tx, safeOwner, notebookId, sourceId);
    if (!linked) throw new WorkspaceError('not_found', 'source is not linked to this notebook');
    const inUse = count_active_chats_using_source(tx, safeOwner, notebookId, sourceId);
    if (inUse > 0) throw new WorkspaceError('source_in_use', `source is used by ${inUse} chat${inUse === 1 ? '' : 's'} in this notebook`);
    tx.prepare('DELETE FROM notebook_sources WHERE owner = ? AND notebook_id = ? AND source_id = ?').run(safeOwner, notebookId, sourceId);
    return { unlinked: true, notebookId, sourceId };
  }));
};
