import type { DatabaseSync } from 'node:sqlite';
import { CollabError, bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, parse_json, with_db, with_tx } from './db.ts';
import {
  is_platform_moderator,
  require_active,
  require_resource_edit,
  require_resource_manage,
  require_resource_view,
  resolve_resource_access,
  type ResourceRole,
} from './acl.ts';
import {
  assert_content_approved,
  can_view_moderated,
  moderate_content,
  record_audit,
} from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import {
  is_object,
  is_uuid,
  object_input,
  read_int,
  read_optional_string,
  read_string,
  sanitize_inline,
  sanitize_multiline,
} from './validate.ts';

export const MAX_DOC_CHARS = 200_000;
const PRESENCE_TTL_MS = 45_000;

export type TextOp = { retain: number } | { insert: string } | { delete: number };

export type DocRecord = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  content: string;
  revision: number;
  moderationState: string;
  lastEditedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

export type PresenceParticipant = {
  userId: string;
  displayName: string;
  cursor: number;
  selectionEnd: number | null;
  typing: boolean;
  updatedAt: number;
  isSelf?: boolean;
};

export type DocContributor = {
  userId: string | null;
  displayName: string;
  revisions: number;
  lastAt: number;
};

export type DocSummary = DocRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  preview: string;
  contributorCount: number;
};

export type DocDetail = DocRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  canManage: boolean;
  presence: PresenceParticipant[];
  contributors: DocContributor[];
  revisionCount: number;
  serverNow: number;
};

type DocRow = {
  id: string;
  owner_id: string;
  group_id: string | null;
  title: string;
  content: string;
  revision: number;
  moderation_state: string;
  last_edited_by: string | null;
  created_at: number;
  updated_at: number;
};

const map_doc = (row: DocRow): DocRecord => ({
  id: row.id,
  ownerId: row.owner_id,
  groupId: row.group_id ?? null,
  title: row.title,
  content: row.content ?? '',
  revision: Number(row.revision),
  moderationState: row.moderation_state,
  lastEditedBy: row.last_edited_by ?? null,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const compact_ops = (ops: TextOp[]): TextOp[] => {
  const out: TextOp[] = [];
  for (const op of ops) {
    if ('retain' in op) {
      if (op.retain <= 0) continue;
      const last = out.at(-1);
      if (last && 'retain' in last) last.retain += op.retain;
      else out.push({ retain: op.retain });
    } else if ('delete' in op) {
      if (op.delete <= 0) continue;
      const last = out.at(-1);
      if (last && 'delete' in last) last.delete += op.delete;
      else out.push({ delete: op.delete });
    } else if ('insert' in op) {
      if (!op.insert) continue;
      const last = out.at(-1);
      if (last && 'insert' in last) last.insert += op.insert;
      else out.push({ insert: op.insert });
    }
  }
  return out;
};

export const normalize_ops = (rawOps: unknown, baseLength: number): TextOp[] => {
  if (!Array.isArray(rawOps)) throw bad_request('ops must be a list');
  if (rawOps.length > 5000) throw bad_request('too many operations');
  const ops: TextOp[] = [];
  for (const raw of rawOps) {
    if (!is_object(raw)) throw bad_request('invalid operation');
    const keys = Object.keys(raw);
    if (keys.length !== 1) throw bad_request('each operation must have exactly one key');
    const key = keys[0];
    if (key === 'retain' || key === 'delete') {
      const n = raw[key];
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw bad_request(`invalid ${key} operation`);
      ops.push(key === 'retain' ? { retain: n } : { delete: n });
    } else if (key === 'insert') {
      const text = raw.insert;
      if (typeof text !== 'string') throw bad_request('insert must be text');
      if (text.length > MAX_DOC_CHARS) throw bad_request('insert is too large');
      ops.push({ insert: text });
    } else {
      throw bad_request('unknown operation');
    }
  }
  const compacted = compact_ops(ops);
  let consumed = 0;
  for (const op of compacted) {
    if ('retain' in op) consumed += op.retain;
    else if ('delete' in op) consumed += op.delete;
  }
  if (consumed > baseLength) throw bad_request('operations exceed document length');
  if (consumed < baseLength) compacted.push({ retain: baseLength - consumed });
  return compact_ops(compacted);
};

export const apply_text_ops = (doc: string, ops: TextOp[]): string => {
  let pos = 0;
  const out: string[] = [];
  for (const op of ops) {
    if ('retain' in op) {
      if (pos + op.retain > doc.length) throw bad_request('retain beyond document length');
      out.push(doc.slice(pos, pos + op.retain));
      pos += op.retain;
    } else if ('delete' in op) {
      if (pos + op.delete > doc.length) throw bad_request('delete beyond document length');
      pos += op.delete;
    } else {
      out.push(op.insert);
    }
  }
  out.push(doc.slice(pos));
  const result = out.join('');
  if (result.length > MAX_DOC_CHARS) throw bad_request('document is too large');
  return result;
};

export const ops_have_change = (ops: TextOp[]): boolean =>
  ops.some(op => ('insert' in op && op.insert.length > 0) || ('delete' in op && op.delete > 0));

export const diff_text_ops = (base: string, next: string): TextOp[] => {
  let prefix = 0;
  const maxPrefix = Math.min(base.length, next.length);
  while (prefix < maxPrefix && base.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix++;
  let suffix = 0;
  const maxSuffix = Math.min(base.length - prefix, next.length - prefix);
  while (suffix < maxSuffix && base.charCodeAt(base.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)) suffix++;
  const ops: TextOp[] = [];
  if (prefix > 0) ops.push({ retain: prefix });
  const deleteLen = base.length - prefix - suffix;
  if (deleteLen > 0) ops.push({ delete: deleteLen });
  const inserted = next.slice(prefix, next.length - suffix);
  if (inserted) ops.push({ insert: inserted });
  if (suffix > 0) ops.push({ retain: suffix });
  return compact_ops(ops);
};

type Part = { kind: 'retain'; n: number } | { kind: 'insert'; s: string } | { kind: 'delete'; n: number };

const to_parts = (ops: TextOp[]): Part[] => {
  const parts: Part[] = [];
  for (const op of ops) {
    if ('retain' in op && op.retain > 0) parts.push({ kind: 'retain', n: op.retain });
    else if ('delete' in op && op.delete > 0) parts.push({ kind: 'delete', n: op.delete });
    else if ('insert' in op && op.insert) parts.push({ kind: 'insert', s: op.insert });
  }
  return parts;
};

// Operational transform: returns a' (applies after b) and b' (applies after a).
export const transform_ops = (opsA: TextOp[], opsB: TextOp[]): { a: TextOp[]; b: TextOp[] } => {
  const a = to_parts(opsA);
  const b = to_parts(opsB);
  const outA: TextOp[] = [];
  const outB: TextOp[] = [];
  const push = (target: TextOp[], op: TextOp) => target.push(op);
  while (a.length || b.length) {
    if (!a.length) {
      const y = b.shift()!;
      if (y.kind === 'insert') {
        push(outB, { insert: y.s });
        push(outA, { retain: y.s.length });
      } else if (y.kind === 'retain') {
        push(outB, { retain: y.n });
        push(outA, { retain: y.n });
      } else {
        push(outB, { delete: y.n });
      }
      continue;
    }
    if (!b.length) {
      const x = a.shift()!;
      if (x.kind === 'insert') {
        push(outA, { insert: x.s });
        push(outB, { retain: x.s.length });
      } else if (x.kind === 'retain') {
        push(outA, { retain: x.n });
        push(outB, { retain: x.n });
      } else {
        push(outA, { delete: x.n });
      }
      continue;
    }
    const x = a[0];
    const y = b[0];
    if (x.kind === 'insert') {
      a.shift();
      push(outA, { insert: x.s });
      push(outB, { retain: x.s.length });
      continue;
    }
    if (y.kind === 'insert') {
      b.shift();
      push(outB, { insert: y.s });
      push(outA, { retain: y.s.length });
      continue;
    }
    const n = Math.min(x.n, y.n);
    if (x.kind === 'retain' && y.kind === 'retain') {
      push(outA, { retain: n });
      push(outB, { retain: n });
    } else if (x.kind === 'delete' && y.kind === 'delete') {
      // Both sides remove the same base range; neither needs an operation for it.
    } else if (x.kind === 'delete') {
      push(outA, { delete: n });
    } else {
      push(outB, { delete: n });
    }
    x.n -= n;
    y.n -= n;
    if (x.n === 0) a.shift();
    if (y.n === 0) b.shift();
  }
  return { a: compact_ops(outA), b: compact_ops(outB) };
};

const doc_resource = (row: DocRow) => ({ kind: 'doc', resourceId: row.id, ownerId: row.owner_id, groupId: row.group_id });

export const doc_access = (db: DatabaseSync, user: PublicUser, row: DocRow, now = Date.now()) =>
  resolve_resource_access(db, user, doc_resource(row), now);

const list_presence = (db: DatabaseSync, docId: string, viewerId: string, now = Date.now()): PresenceParticipant[] => {
  db.prepare('delete from doc_presence where doc_id = ? and updated_at < ?').run(docId, now - PRESENCE_TTL_MS);
  const rows = db.prepare(
    `select p.*, u.display_name as current_name from doc_presence p
     left join users u on u.id = p.user_id
     where p.doc_id = ? order by p.updated_at desc`
  ).all(docId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: String(row.user_id),
    displayName: String(row.current_name ?? row.display_name ?? 'Collaborator'),
    cursor: Number(row.cursor ?? 0),
    selectionEnd: row.selection_end === null || row.selection_end === undefined ? null : Number(row.selection_end),
    typing: Number(row.typing) === 1,
    updatedAt: Number(row.updated_at),
    isSelf: String(row.user_id) === viewerId,
  }));
};

const list_contributors = (db: DatabaseSync, docId: string): DocContributor[] => {
  const rows = db.prepare(
    `select r.author_id, max(r.author_name) as author_name, count(*) as revisions, max(r.created_at) as last_at
     from doc_revisions r where r.doc_id = ? group by r.author_id order by last_at desc limit 20`
  ).all(docId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: row.author_id ? String(row.author_id) : null,
    displayName: String(row.author_name || 'Member'),
    revisions: Number(row.revisions ?? 0),
    lastAt: Number(row.last_at ?? 0),
  }));
};

const detail_from_db = (db: DatabaseSync, row: DocRow, user: PublicUser, now: number): DocDetail => {
  const access = doc_access(db, user, row, now);
  const revisionCount = Number((db.prepare('select count(*) as n from doc_revisions where doc_id = ?').get(row.id) as { n?: number })?.n ?? 0);
  return {
    ...map_doc(row),
    myRole: access.role,
    canEdit: access.canEdit,
    canManage: access.canManage,
    presence: list_presence(db, row.id, user.id, now),
    contributors: list_contributors(db, row.id),
    revisionCount,
    serverNow: now,
  };
};

const load_doc_for_view = (db: DatabaseSync, user: PublicUser, docId: string, now: number): { row: DocRow; access: ReturnType<typeof doc_access> } => {
  if (!is_uuid(docId)) throw not_found('Document');
  const row = db.prepare('select * from docs where id = ?').get(docId) as DocRow | undefined;
  if (!row) throw not_found('Document');
  const access = require_resource_view(db, user, doc_resource(row), now);
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Document');
  return { row, access };
};

const load_doc_for_edit = (db: DatabaseSync, user: PublicUser, docId: string, now: number): { row: DocRow; access: ReturnType<typeof doc_access> } => {
  if (!is_uuid(docId)) throw not_found('Document');
  const row = db.prepare('select * from docs where id = ?').get(docId) as DocRow | undefined;
  if (!row) throw not_found('Document');
  const access = require_resource_edit(db, user, doc_resource(row), now);
  if (row.moderation_state === 'removed') throw new CollabError('removed', 'This document was removed by moderation.', 403);
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Document');
  return { row, access };
};

const sync_audit = (db: DatabaseSync, actorId: string, action: string, docId: string, metadata?: Record<string, unknown>, now = Date.now()) => {
  record_audit(db, actorId, action, 'doc', docId, metadata, now);
};

export const create_doc = (userInput: PublicUser, rawInput: unknown, now = Date.now()): DocDetail => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 160 });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  const initial = read_optional_string(input, 'content', { multiline: true, max: MAX_DOC_CHARS, default: '' }) ?? '';
  assert_content_approved([title], ['title']);
  if (groupId) assert_content_approved([initial], ['content']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'doc_create', user.id, 60, 10 * 60 * 1000, now);
    if (groupId) {
      if (!is_uuid(groupId)) throw not_found('Study group');
      const membership = db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, user.id) as { role?: string } | undefined;
      if (!membership) {
        const group = db.prepare('select owner_id from groups where id = ?').get(groupId) as { owner_id?: string } | undefined;
        if (!group) throw not_found('Study group');
        if (group.owner_id !== user.id) throw forbidden('You must be a member of this study group.');
      }
      const role = (db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, user.id) as { role?: string } | undefined)?.role;
      if (!role || !['owner', 'moderator', 'editor', 'teacher'].includes(role)) throw forbidden('Editor access to this study group is required.');
    }
    const id = new_id();
    const content = sanitize_multiline(initial, MAX_DOC_CHARS);
    db.prepare(
      `insert into docs (id, owner_id, group_id, title, content, revision, moderation_state, last_edited_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, 1, 'approved', ?, ?, ?)`
    ).run(id, user.id, groupId || null, title, content, user.id, now, now);
    db.prepare(
      `insert into doc_revisions (doc_id, revision, author_id, author_name, ops_json, content, summary, created_at)
       values (?, 1, ?, ?, '[]', ?, ?, ?)`
    ).run(id, user.id, user.displayName, content, 'created document', now);
    sync_audit(db, user.id, 'doc.created', id, { groupId: groupId || null }, now);
    const row = db.prepare('select * from docs where id = ?').get(id) as DocRow;
    return detail_from_db(db, row, user, now);
  }));
};

export const list_docs = (userInput: PublicUser, query: { groupId?: string | null } = {}): DocSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select d.* from docs d
       where (
         d.owner_id = ?
         or (d.group_id is not null and d.group_id in (select group_id from group_members where user_id = ?))
         or exists (select 1 from shares s where s.resource_kind = 'doc' and s.resource_id = d.id and s.revoked_at is null
              and ((s.grantee_type = 'user' and s.grantee_id = ?)
                or (s.grantee_type = 'group' and s.grantee_id in (select group_id from group_members where user_id = ?))))
         or ? = 1
       )
       and (? is null or d.group_id = ?)
       order by d.updated_at desc limit 200`
    ).all(user.id, user.id, user.id, user.id, modFlag, query.groupId ?? null, query.groupId ?? null) as DocRow[];
    const out: DocSummary[] = [];
    for (const row of rows) {
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) continue;
      const access = doc_access(db, user, row);
      if (!access.canView) continue;
      const contributorCount = Number((db.prepare('select count(distinct author_id) as n from doc_revisions where doc_id = ?').get(row.id) as { n?: number })?.n ?? 0);
      out.push({
        ...map_doc(row),
        myRole: access.role,
        canEdit: access.canEdit,
        preview: row.content.slice(0, 240),
        contributorCount,
      });
    }
    return out;
  });
};

export const get_doc = (userInput: PublicUser, docId: string, now = Date.now()): DocDetail => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const { row } = load_doc_for_view(db, user, docId, now);
    return detail_from_db(db, row, user, now);
  });
};

export const update_doc = (userInput: PublicUser, docId: string, rawInput: unknown, now = Date.now()): DocDetail => {
  const input = object_input(rawInput);
  const title = read_optional_string(input, 'title', { min: 1, max: 160 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const { row } = load_doc_for_edit(db, user, docId, now);
    if (title !== undefined) {
      assert_content_approved([title], ['title']);
      db.prepare('update docs set title = ?, updated_at = ? where id = ?').run(title, now, row.id);
      sync_audit(db, user.id, 'doc.renamed', row.id, {}, now);
    }
    const next = db.prepare('select * from docs where id = ?').get(row.id) as DocRow;
    return detail_from_db(db, next, user, now);
  }));
};

export const delete_doc = (userInput: PublicUser, docId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(docId)) throw not_found('Document');
    const row = db.prepare('select * from docs where id = ?').get(docId) as DocRow | undefined;
    if (!row) throw not_found('Document');
    require_resource_manage(db, user, doc_resource(row), now);
    db.prepare('delete from docs where id = ?').run(docId);
    sync_audit(db, user.id, 'doc.deleted', docId, {}, now);
    return { deleted: true as const };
  }));
};

export type SyncResult = {
  docId: string;
  revision: number;
  content: string;
  changed: boolean;
  merged: boolean;
  ops: TextOp[];
  updatedAt: number;
  authorId: string;
  authorName: string;
  serverNow: number;
};

export const sync_doc = (userInput: PublicUser, docId: string, rawInput: unknown, now = Date.now()): SyncResult => {
  const input = object_input(rawInput);
  const baseRevision = read_int(input, 'baseRevision', { min: 1, max: 1_000_000_000 });
  const summary = read_optional_string(input, 'summary', { max: 200, default: '' }) ?? '';
  const hasOps = input.ops !== undefined && input.ops !== null;
  const hasContent = input.content !== undefined && input.content !== null;
  if (!hasOps && !hasContent) throw bad_request('ops or content is required');
  if (hasContent && typeof input.content !== 'string') throw bad_request('content must be text');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, `doc_sync:${docId}`, user.id, 600, 60 * 1000, now);
    const { row } = load_doc_for_edit(db, user, docId, now);
    if (baseRevision > row.revision) throw conflict('Revision is ahead of the server.', { currentRevision: row.revision });
    const baseRow = db.prepare('select * from doc_revisions where doc_id = ? and revision = ?').get(row.id, baseRevision) as Record<string, unknown> | undefined;
    if (!baseRow) throw bad_request('Unknown base revision');
    const baseContent = String(baseRow.content ?? '');
    let clientOps: TextOp[];
    if (hasOps) {
      clientOps = normalize_ops(input.ops, baseContent.length);
    } else {
      const nextContent = sanitize_multiline(String(input.content), MAX_DOC_CHARS);
      if (nextContent.length > MAX_DOC_CHARS) throw bad_request('document is too large');
      clientOps = normalize_ops(diff_text_ops(baseContent, nextContent), baseContent.length);
    }
    const merged = baseRevision < row.revision;
    if (merged) {
      const revisions = db.prepare(
        'select revision, ops_json, content from doc_revisions where doc_id = ? and revision > ? and revision <= ? order by revision asc'
      ).all(row.id, baseRevision, row.revision) as Record<string, unknown>[];
      let prevContent = baseContent;
      for (const revision of revisions) {
        const serverOps = normalize_ops(parse_json(revision.ops_json, []), prevContent.length);
        const transformed = transform_ops(clientOps, serverOps);
        clientOps = transformed.a;
        prevContent = String(revision.content ?? '');
      }
    }
    const currentContent = row.content ?? '';
    if (!ops_have_change(clientOps)) {
      return {
        docId: row.id,
        revision: row.revision,
        content: currentContent,
        changed: false,
        merged,
        ops: [],
        updatedAt: row.updated_at,
        authorId: user.id,
        authorName: user.displayName,
        serverNow: now,
      };
    }
    const nextContent = apply_text_ops(currentContent, clientOps);
    const isShared = row.group_id !== null || !!db.prepare(
      "select 1 from shares where resource_kind = 'doc' and resource_id = ? and revoked_at is null limit 1"
    ).get(row.id);
    if (isShared) {
      const moderation = moderate_content([nextContent], { fields: ['content'] });
      if (moderation.decision !== 'approved') {
        throw new CollabError('content_rejected', 'This content did not pass the community safety filter.', 422, {
          decision: moderation.decision,
          flags: moderation.flags,
        });
      }
    }
    const revision = row.revision + 1;
    const storedOps = normalize_ops(clientOps, currentContent.length);
    db.prepare(
      `insert into doc_revisions (doc_id, revision, author_id, author_name, ops_json, content, summary, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(row.id, revision, user.id, user.displayName, JSON.stringify(storedOps), nextContent, sanitize_inline(summary, 200), now);
    db.prepare(
      'update docs set content = ?, revision = ?, last_edited_by = ?, updated_at = ? where id = ?'
    ).run(nextContent, revision, user.id, now, row.id);
    return {
      docId: row.id,
      revision,
      content: nextContent,
      changed: true,
      merged,
      ops: storedOps,
      updatedAt: now,
      authorId: user.id,
      authorName: user.displayName,
      serverNow: now,
    };
  }));
};

export type DocRevision = {
  revision: number;
  authorId: string | null;
  authorName: string;
  summary: string;
  ops: TextOp[];
  content: string;
  createdAt: number;
};

export const list_doc_revisions = (userInput: PublicUser, docId: string, limit = 30): DocRevision[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const { row } = load_doc_for_view(db, user, docId, Date.now());
    const bounded = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 30)));
    const rows = db.prepare(
      'select * from doc_revisions where doc_id = ? order by revision desc limit ?'
    ).all(row.id, bounded) as Record<string, unknown>[];
    return rows.map(item => ({
      revision: Number(item.revision),
      authorId: item.author_id ? String(item.author_id) : null,
      authorName: String(item.author_name ?? ''),
      summary: String(item.summary ?? ''),
      ops: parse_json<TextOp[]>(item.ops_json, []),
      content: String(item.content ?? ''),
      createdAt: Number(item.created_at),
    }));
  });
};

export const update_doc_presence = (
  userInput: PublicUser,
  docId: string,
  rawInput: unknown,
  now = Date.now()
): { participants: PresenceParticipant[]; serverNow: number } => {
  const input = object_input(rawInput);
  const cursor = read_int(input, 'cursor', { min: 0, max: MAX_DOC_CHARS, optional: true, default: 0 });
  const selectionEnd = input.selectionEnd === undefined || input.selectionEnd === null
    ? null
    : read_int(input, 'selectionEnd', { min: 0, max: MAX_DOC_CHARS });
  const typing = input.typing === true;
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const { row } = load_doc_for_view(db, user, docId, now);
    const maxCursor = Math.min(cursor, row.content.length);
    const maxSelection = selectionEnd === null ? null : Math.min(selectionEnd, row.content.length);
    db.prepare(
      `insert into doc_presence (doc_id, user_id, display_name, cursor, selection_end, typing, updated_at)
       values (?, ?, ?, ?, ?, ?, ?)
       on conflict(doc_id, user_id) do update set display_name = excluded.display_name, cursor = excluded.cursor,
         selection_end = excluded.selection_end, typing = excluded.typing, updated_at = excluded.updated_at`
    ).run(row.id, user.id, user.displayName, maxCursor, maxSelection, typing ? 1 : 0, now);
    return { participants: list_presence(db, row.id, user.id, now), serverNow: now };
  }));
};

export const get_doc_presence = (
  userInput: PublicUser,
  docId: string,
  now = Date.now()
): { participants: PresenceParticipant[]; revision: number; serverNow: number } => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const { row } = load_doc_for_view(db, user, docId, now);
    return { participants: list_presence(db, row.id, user.id, now), revision: row.revision, serverNow: now };
  });
};

export const DOC_TEST_HELPERS = { forbidden };
