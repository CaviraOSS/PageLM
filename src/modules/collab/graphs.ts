import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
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
import { assert_content_approved, can_view_moderated, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import {
  is_object,
  is_uuid,
  object_input,
  read_optional_string,
  read_string,
  sanitize_inline,
  sanitize_multiline,
} from './validate.ts';

export const MAX_GRAPH_NODES = 200;
export const MAX_GRAPH_EDGES = 500;

export type GraphNode = {
  id: string;
  label: string;
  description: string;
  x: number;
  y: number;
  updatedAt: number;
  updatedBy: string | null;
  updatedByName: string;
};

export type GraphEdge = {
  id: string;
  from: string;
  to: string;
  label: string;
  updatedAt: number;
  updatedBy: string | null;
  updatedByName: string;
};

export type GraphContributor = {
  userId: string | null;
  displayName: string;
  edits: number;
  lastAt: number;
};

export type GraphRecord = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  description: string;
  revision: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
};

export type GraphSummary = GraphRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  nodeCount: number;
  edgeCount: number;
};

export type GraphDetail = GraphRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  canManage: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
  contributors: GraphContributor[];
  serverNow: number;
};

type GraphRow = {
  id: string;
  owner_id: string;
  group_id: string | null;
  title: string;
  description: string;
  revision: number;
  moderation_state: string;
  created_at: number;
  updated_at: number;
};

const map_graph = (row: GraphRow): GraphRecord => ({
  id: row.id,
  ownerId: row.owner_id,
  groupId: row.group_id ?? null,
  title: row.title,
  description: row.description ?? '',
  revision: Number(row.revision),
  moderationState: row.moderation_state,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const graph_resource = (row: GraphRow) => ({ kind: 'graph', resourceId: row.id, ownerId: row.owner_id, groupId: row.group_id });

const load_nodes = (db: DatabaseSync, graphId: string): GraphNode[] => {
  const rows = db.prepare('select * from graph_nodes where graph_id = ? order by updated_at asc, node_id asc').all(graphId) as Record<string, unknown>[];
  return rows.map(row => ({
    id: String(row.node_id),
    label: String(row.label),
    description: String(row.description ?? ''),
    x: Number(row.x ?? 0),
    y: Number(row.y ?? 0),
    updatedAt: Number(row.updated_at),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedByName: String(row.updated_by_name ?? ''),
  }));
};

const load_edges = (db: DatabaseSync, graphId: string): GraphEdge[] => {
  const rows = db.prepare('select * from graph_edges where graph_id = ? order by updated_at asc, edge_id asc').all(graphId) as Record<string, unknown>[];
  return rows.map(row => ({
    id: String(row.edge_id),
    from: String(row.from_node),
    to: String(row.to_node),
    label: String(row.label ?? ''),
    updatedAt: Number(row.updated_at),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedByName: String(row.updated_by_name ?? ''),
  }));
};

const load_contributors = (db: DatabaseSync, graphId: string): GraphContributor[] => {
  const rows = db.prepare(
    `select updated_by as user_id, max(updated_by_name) as display_name, count(*) as edits, max(updated_at) as last_at
     from (
       select updated_by, updated_by_name, updated_at from graph_nodes where graph_id = ?
       union all
       select updated_by, updated_by_name, updated_at from graph_edges where graph_id = ?
     ) group by updated_by order by last_at desc limit 30`
  ).all(graphId, graphId) as Record<string, unknown>[];
  const map = new Map<string, GraphContributor>();
  for (const row of rows) {
    const key = row.user_id ? String(row.user_id) : '';
    map.set(key, {
      userId: row.user_id ? String(row.user_id) : null,
      displayName: String(row.display_name || 'Member'),
      edits: Number(row.edits ?? 0),
      lastAt: Number(row.last_at ?? 0),
    });
  }
  const revisions = db.prepare(
    'select author_id, author_name, count(*) as edits, max(created_at) as last_at from graph_revisions where graph_id = ? group by author_id'
  ).all(graphId) as Record<string, unknown>[];
  for (const row of revisions) {
    const key = row.author_id ? String(row.author_id) : '';
    const existing = map.get(key);
    if (existing) {
      existing.edits += Number(row.edits ?? 0);
      existing.lastAt = Math.max(existing.lastAt, Number(row.last_at ?? 0));
    } else {
      map.set(key, {
        userId: row.author_id ? String(row.author_id) : null,
        displayName: String(row.author_name || 'Member'),
        edits: Number(row.edits ?? 0),
        lastAt: Number(row.last_at ?? 0),
      });
    }
  }
  return [...map.values()].sort((a, b) => b.lastAt - a.lastAt);
};

const detail_from_db = (db: DatabaseSync, row: GraphRow, user: PublicUser, now: number): GraphDetail => {
  const access = resolve_resource_access(db, user, graph_resource(row), now);
  return {
    ...map_graph(row),
    myRole: access.role,
    canEdit: access.canEdit,
    canManage: access.canManage,
    nodes: load_nodes(db, row.id),
    edges: load_edges(db, row.id),
    contributors: load_contributors(db, row.id),
    serverNow: now,
  };
};

const load_graph_for_view = (db: DatabaseSync, user: PublicUser, graphId: string, now: number) => {
  if (!is_uuid(graphId)) throw not_found('Concept graph');
  const row = db.prepare('select * from graphs where id = ?').get(graphId) as GraphRow | undefined;
  if (!row) throw not_found('Concept graph');
  require_resource_view(db, user, graph_resource(row), now);
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Concept graph');
  return row;
};

const load_graph_for_edit = (db: DatabaseSync, user: PublicUser, graphId: string, now: number) => {
  if (!is_uuid(graphId)) throw not_found('Concept graph');
  const row = db.prepare('select * from graphs where id = ?').get(graphId) as GraphRow | undefined;
  if (!row) throw not_found('Concept graph');
  require_resource_edit(db, user, graph_resource(row), now);
  if (row.moderation_state === 'removed') throw forbidden('This graph was removed by moderation.');
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Concept graph');
  return row;
};

export const create_graph = (userInput: PublicUser, rawInput: unknown, now = Date.now()): GraphDetail => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 160 });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 1500, default: '' });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  assert_content_approved([title, description], ['title', 'description']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'graph_create', user.id, 40, 10 * 60 * 1000, now);
    if (groupId) {
      if (!is_uuid(groupId)) throw not_found('Study group');
      const group = db.prepare('select owner_id from groups where id = ?').get(groupId) as { owner_id?: string } | undefined;
      if (!group) throw not_found('Study group');
      const membership = db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, user.id) as { role?: string } | undefined;
      const role = membership?.role ?? (group.owner_id === user.id ? 'owner' : null);
      if (!role) throw forbidden('You must be a member of this study group.');
      if (!['owner', 'moderator', 'editor', 'teacher'].includes(role)) throw forbidden('Editor access to this study group is required.');
    }
    const id = new_id();
    db.prepare(
      `insert into graphs (id, owner_id, group_id, title, description, revision, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, 1, 'approved', ?, ?)`
    ).run(id, user.id, groupId || null, title, description, now, now);
    db.prepare(
      'insert into graph_revisions (graph_id, revision, author_id, author_name, ops_json, created_at) values (?, 1, ?, ?, ?, ?)'
    ).run(id, user.id, user.displayName, '[]', now);
    record_audit(db, user.id, 'graph.created', 'graph', id, { groupId: groupId || null }, now);
    const row = db.prepare('select * from graphs where id = ?').get(id) as GraphRow;
    return detail_from_db(db, row, user, now);
  }));
};

export const list_graphs = (userInput: PublicUser, query: { groupId?: string | null } = {}): GraphSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select g.* from graphs g
       where (
         g.owner_id = ?
         or (g.group_id is not null and g.group_id in (select group_id from group_members where user_id = ?))
         or exists (select 1 from shares s where s.resource_kind = 'graph' and s.resource_id = g.id and s.revoked_at is null
              and ((s.grantee_type = 'user' and s.grantee_id = ?)
                or (s.grantee_type = 'group' and s.grantee_id in (select group_id from group_members where user_id = ?))))
         or ? = 1
       )
       and (? is null or g.group_id = ?)
       order by g.updated_at desc limit 200`
    ).all(user.id, user.id, user.id, user.id, modFlag, query.groupId ?? null, query.groupId ?? null) as GraphRow[];
    const out: GraphSummary[] = [];
    for (const row of rows) {
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) continue;
      const access = resolve_resource_access(db, user, graph_resource(row));
      if (!access.canView) continue;
      const nodeCount = Number((db.prepare('select count(*) as n from graph_nodes where graph_id = ?').get(row.id) as { n?: number })?.n ?? 0);
      const edgeCount = Number((db.prepare('select count(*) as n from graph_edges where graph_id = ?').get(row.id) as { n?: number })?.n ?? 0);
      out.push({ ...map_graph(row), myRole: access.role, canEdit: access.canEdit, nodeCount, edgeCount });
    }
    return out;
  });
};

export const get_graph = (userInput: PublicUser, graphId: string, now = Date.now()): GraphDetail => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const row = load_graph_for_view(db, user, graphId, now);
    return detail_from_db(db, row, user, now);
  });
};

export const update_graph = (userInput: PublicUser, graphId: string, rawInput: unknown, now = Date.now()): GraphDetail => {
  const input = object_input(rawInput);
  const title = read_optional_string(input, 'title', { min: 1, max: 160 });
  const description = read_optional_string(input, 'description', { multiline: true, max: 1500 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_graph_for_edit(db, user, graphId, now);
    const nextTitle = title ?? row.title;
    const nextDescription = description ?? row.description;
    assert_content_approved([nextTitle, nextDescription], ['title', 'description']);
    db.prepare('update graphs set title = ?, description = ?, updated_at = ? where id = ?').run(nextTitle, nextDescription, now, row.id);
    record_audit(db, user.id, 'graph.updated', 'graph', row.id, {}, now);
    const updated = db.prepare('select * from graphs where id = ?').get(row.id) as GraphRow;
    return detail_from_db(db, updated, user, now);
  }));
};

export const delete_graph = (userInput: PublicUser, graphId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(graphId)) throw not_found('Concept graph');
    const row = db.prepare('select * from graphs where id = ?').get(graphId) as GraphRow | undefined;
    if (!row) throw not_found('Concept graph');
    require_resource_manage(db, user, graph_resource(row), now);
    db.prepare('delete from graphs where id = ?').run(graphId);
    record_audit(db, user.id, 'graph.deleted', 'graph', graphId, {}, now);
    return { deleted: true as const };
  }));
};

type ParsedOp =
  | { op: 'upsert-node'; nodeId: string; label?: string; description?: string; x?: number; y?: number; providedLabel: boolean }
  | { op: 'remove-node'; nodeId: string }
  | { op: 'upsert-edge'; edgeId: string; from: string; to: string; label?: string }
  | { op: 'remove-edge'; edgeId: string };

const read_coord = (raw: Record<string, unknown>, key: string): number | undefined => {
  if (raw[key] === undefined || raw[key] === null) return undefined;
  const value = raw[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw bad_request(`${key} must be a number`);
  return Math.max(-5000, Math.min(5000, value));
};

const parse_ops = (rawOps: unknown, maxEdits: number, moderate: boolean): ParsedOp[] => {
  if (!Array.isArray(rawOps) || rawOps.length === 0) throw bad_request('ops must be a non-empty list');
  if (rawOps.length > 200) throw bad_request('too many operations');
  const ops: ParsedOp[] = [];
  for (const item of rawOps) {
    if (!is_object(item)) throw bad_request('invalid graph operation');
    const op = item.op;
    if (moderate) assert_content_approved(collect_labels(item), ['label', 'description']);
    if (op === 'upsert-node') {
      const nodeId = item.nodeId === undefined || item.nodeId === null ? new_id() : read_string(item, 'nodeId', { max: 80, pattern: /^[a-zA-Z0-9_.:-]+$/, patternMessage: 'invalid nodeId' });
      const label = item.label === undefined || item.label === null ? undefined : read_string(item, 'label', { min: 1, max: 120 });
      const description = item.description === undefined || item.description === null ? undefined : read_string(item, 'description', { multiline: true, max: 1000, default: '' });
      const x = read_coord(item, 'x');
      const y = read_coord(item, 'y');
      ops.push({ op: 'upsert-node', nodeId, ...(label !== undefined ? { label } : {}), ...(description !== undefined ? { description } : {}), ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}), providedLabel: label !== undefined });
    } else if (op === 'remove-node') {
      ops.push({ op: 'remove-node', nodeId: read_string(item, 'nodeId', { max: 80 }) });
    } else if (op === 'upsert-edge') {
      const edgeId = item.edgeId === undefined || item.edgeId === null ? new_id() : read_string(item, 'edgeId', { max: 80, pattern: /^[a-zA-Z0-9_.:-]+$/, patternMessage: 'invalid edgeId' });
      const from = read_string(item, 'from', { max: 80 });
      const to = read_string(item, 'to', { max: 80 });
      if (from === to) throw bad_request('an edge cannot connect a node to itself');
      const label = item.label === undefined || item.label === null ? undefined : read_string(item, 'label', { max: 120, default: '' });
      ops.push({ op: 'upsert-edge', edgeId, from, to, ...(label !== undefined ? { label } : {}) });
    } else if (op === 'remove-edge') {
      ops.push({ op: 'remove-edge', edgeId: read_string(item, 'edgeId', { max: 80 }) });
    } else {
      throw bad_request('unknown graph operation');
    }
    if (ops.length > maxEdits) throw bad_request('too many operations');
  }
  return ops;
};

const collect_labels = (item: Record<string, unknown>): string[] => {
  const out: string[] = [];
  for (const key of ['label', 'description']) {
    if (typeof item[key] === 'string' && (item[key] as string).trim()) out.push(item[key] as string);
  }
  return out;
};

export type GraphSyncResult = GraphDetail & { merged: boolean; appliedOps: number };

export const sync_graph = (userInput: PublicUser, graphId: string, rawInput: unknown, now = Date.now()): GraphSyncResult => {
  const input = object_input(rawInput);
  const baseRevision = input.baseRevision === undefined || input.baseRevision === null ? 0 : Number(input.baseRevision);
  if (!Number.isInteger(baseRevision) || baseRevision < 0) throw bad_request('invalid baseRevision');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, `graph_sync:${graphId}`, user.id, 300, 60 * 1000, now);
    const row = load_graph_for_edit(db, user, graphId, now);
    if (baseRevision > row.revision) throw conflict('Revision is ahead of the server.', { currentRevision: row.revision });
    const sharedGraph = row.group_id !== null || !!db.prepare(
      "select 1 from shares where resource_kind = 'graph' and resource_id = ? and revoked_at is null limit 1"
    ).get(row.id);
    const ops = parse_ops(input.ops, 200, sharedGraph);
    const merged = baseRevision > 0 && baseRevision < row.revision;
    let nodeCount = Number((db.prepare('select count(*) as n from graph_nodes where graph_id = ?').get(row.id) as { n?: number })?.n ?? 0);
    let edgeCount = Number((db.prepare('select count(*) as n from graph_edges where graph_id = ?').get(row.id) as { n?: number })?.n ?? 0);
    const getNode = db.prepare('select * from graph_nodes where graph_id = ? and node_id = ?');
    const getEdge = db.prepare('select * from graph_edges where graph_id = ? and edge_id = ?');

    for (const op of ops) {
      if (op.op === 'upsert-node') {
        const existing = getNode.get(row.id, op.nodeId) as Record<string, unknown> | undefined;
        if (!existing) {
          if (!op.providedLabel || !op.label) throw bad_request('label is required for a new node');
          if (nodeCount >= MAX_GRAPH_NODES) throw bad_request(`graph cannot exceed ${MAX_GRAPH_NODES} nodes`);
          db.prepare(
            `insert into graph_nodes (graph_id, node_id, label, description, x, y, updated_at, updated_by, updated_by_name)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(row.id, op.nodeId, op.label, op.description ?? '', op.x ?? 0, op.y ?? 0, now, user.id, user.displayName);
          nodeCount++;
        } else {
          db.prepare(
            `update graph_nodes set label = ?, description = ?, x = ?, y = ?, updated_at = ?, updated_by = ?, updated_by_name = ?
             where graph_id = ? and node_id = ?`
          ).run(
            op.label ?? String(existing.label),
            op.description ?? String(existing.description ?? ''),
            op.x ?? Number(existing.x ?? 0),
            op.y ?? Number(existing.y ?? 0),
            now,
            user.id,
            user.displayName,
            row.id,
            op.nodeId
          );
        }
      } else if (op.op === 'remove-node') {
        const result = db.prepare('delete from graph_nodes where graph_id = ? and node_id = ?').run(row.id, op.nodeId);
        if (Number(result.changes ?? 0) > 0) nodeCount = Math.max(0, nodeCount - 1);
        const removedEdges = db.prepare('delete from graph_edges where graph_id = ? and (from_node = ? or to_node = ?)').run(row.id, op.nodeId, op.nodeId);
        edgeCount = Math.max(0, edgeCount - Number(removedEdges.changes ?? 0));
      } else if (op.op === 'upsert-edge') {
        if (!getNode.get(row.id, op.from) || !getNode.get(row.id, op.to)) throw bad_request('edge endpoints must exist');
        const existing = getEdge.get(row.id, op.edgeId) as Record<string, unknown> | undefined;
        if (!existing) {
          if (edgeCount >= MAX_GRAPH_EDGES) throw bad_request(`graph cannot exceed ${MAX_GRAPH_EDGES} edges`);
          db.prepare(
            `insert into graph_edges (graph_id, edge_id, from_node, to_node, label, updated_at, updated_by, updated_by_name)
             values (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(row.id, op.edgeId, op.from, op.to, op.label ?? '', now, user.id, user.displayName);
          edgeCount++;
        } else {
          db.prepare(
            `update graph_edges set from_node = ?, to_node = ?, label = ?, updated_at = ?, updated_by = ?, updated_by_name = ?
             where graph_id = ? and edge_id = ?`
          ).run(op.from, op.to, op.label ?? String(existing.label ?? ''), now, user.id, user.displayName, row.id, op.edgeId);
        }
      } else {
        const result = db.prepare('delete from graph_edges where graph_id = ? and edge_id = ?').run(row.id, op.edgeId);
        if (Number(result.changes ?? 0) > 0) edgeCount = Math.max(0, edgeCount - 1);
      }
    }
    const revision = row.revision + 1;
    db.prepare('update graphs set revision = ?, updated_at = ? where id = ?').run(revision, now, row.id);
    db.prepare(
      'insert into graph_revisions (graph_id, revision, author_id, author_name, ops_json, created_at) values (?, ?, ?, ?, ?, ?)'
    ).run(row.id, revision, user.id, user.displayName, JSON.stringify(input.ops), now);
    const updated = db.prepare('select * from graphs where id = ?').get(row.id) as GraphRow;
    return { ...detail_from_db(db, updated, user, now), merged, appliedOps: ops.length };
  }));
};

export const list_graph_revisions = (userInput: PublicUser, graphId: string, limit = 30) => {
  return with_db(db => {
    const user = require_active(userInput);
    const row = load_graph_for_view(db, user, graphId, Date.now());
    const bounded = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 30)));
    const rows = db.prepare('select * from graph_revisions where graph_id = ? order by revision desc limit ?').all(row.id, bounded) as Record<string, unknown>[];
    return rows.map(item => ({
      revision: Number(item.revision),
      authorId: item.author_id ? String(item.author_id) : null,
      authorName: String(item.author_name ?? ''),
      ops: parse_json<unknown[]>(item.ops_json, []),
      createdAt: Number(item.created_at),
    }));
  });
};

export const GRAPH_HELPERS = { is_object, sanitize_inline, sanitize_multiline };
