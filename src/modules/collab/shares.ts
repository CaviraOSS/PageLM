import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, with_db, with_tx } from './db.ts';
import {
  is_platform_moderator,
  permission_satisfies,
  require_active,
  type Permission,
} from './acl.ts';
import { assert_content_approved, record_audit } from './moderation.ts';
import { find_user_by_username_in_db, list_workspace_owner_keys, parse_auth_input, type PublicUser } from './auth.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import { is_uuid, object_input, read_enum, read_optional_string, read_string } from './validate.ts';
import { get_notebook, get_notebook_detail } from '../workspace/notebooks.ts';
import { get_artifact } from '../workspace/artifacts.ts';
import { get_source_record } from '../workspace/sources.ts';

export const SHAREABLE_KINDS = ['notebook', 'source', 'artifact', 'deck', 'doc', 'graph', 'course', 'template'] as const;
export type ShareableKind = (typeof SHAREABLE_KINDS)[number];
export const WORKSPACE_RESOURCE_KINDS: readonly ShareableKind[] = ['notebook', 'source', 'artifact'];

export type ShareRecord = {
  id: string;
  resourceKind: ShareableKind;
  resourceId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  granteeType: 'user' | 'group';
  granteeId: string;
  granteeName: string;
  permission: Permission;
  createdAt: number;
};

type ShareRow = {
  id: string;
  resource_kind: string;
  resource_id: string;
  owner_user_id: string;
  owner_key: string | null;
  title: string;
  grantee_type: string;
  grantee_id: string;
  permission: string;
  created_at: number;
  revoked_at: number | null;
};

const share_kind_valid = (value: string): value is ShareableKind => (SHAREABLE_KINDS as readonly string[]).includes(value);

const workspace_resource_meta = (ownerKey: string, kind: 'notebook' | 'artifact' | 'source', resourceId: string): { title: string } | null => {
  if (!is_uuid(resourceId)) return null;
  try {
    if (kind === 'notebook') {
      const notebook = get_notebook(ownerKey, resourceId);
      return notebook ? { title: notebook.title } : null;
    }
    if (kind === 'artifact') {
      const artifact = get_artifact(ownerKey, resourceId);
      return { title: artifact.title };
    }
    const source = get_source_record(ownerKey, resourceId);
    return source ? { title: source.filename } : null;
  } catch {
    return null;
  }
};

const resolve_workspace_ownership = (
  db: DatabaseSync,
  user: PublicUser,
  kind: 'notebook' | 'artifact' | 'source',
  resourceId: string
): { ownerKey: string; title: string } | null => {
  if (!is_uuid(resourceId)) return null;
  for (const ownerKey of list_workspace_owner_keys(db, user.id)) {
    const meta = workspace_resource_meta(ownerKey, kind, resourceId);
    if (meta) return { ownerKey, title: meta.title };
  }
  return null;
};

const resolve_collab_ownership = (
  db: DatabaseSync,
  user: PublicUser,
  kind: ShareableKind,
  resourceId: string
): { title: string; ownerKey?: string | null } | null => {
  if (!is_uuid(resourceId)) return null;
  if (kind === 'deck') {
    const row = db.prepare('select owner_id, title from decks where id = ?').get(resourceId) as { owner_id?: string; title?: string } | undefined;
    return row && row.owner_id === user.id ? { title: String(row.title ?? '') } : null;
  }
  if (kind === 'doc') {
    const row = db.prepare('select owner_id, title from docs where id = ?').get(resourceId) as { owner_id?: string; title?: string } | undefined;
    return row && row.owner_id === user.id ? { title: String(row.title ?? '') } : null;
  }
  if (kind === 'graph') {
    const row = db.prepare('select owner_id, title from graphs where id = ?').get(resourceId) as { owner_id?: string; title?: string } | undefined;
    return row && row.owner_id === user.id ? { title: String(row.title ?? '') } : null;
  }
  if (kind === 'course' || kind === 'template') {
    const row = db.prepare('select author_id, kind, title, status from library_items where id = ?').get(resourceId) as { author_id?: string; kind?: string; title?: string; status?: string } | undefined;
    if (!row || row.author_id !== user.id || row.kind !== kind) return null;
    if (row.status !== 'published') throw forbidden('Only published library items can be shared.');
    return { title: String(row.title ?? '') };
  }
  return null;
};

const grantee_name = (db: DatabaseSync, type: string, id: string): string => {
  if (type === 'user') {
    const row = db.prepare('select display_name from users where id = ?').get(id) as { display_name?: string } | undefined;
    return row?.display_name || 'User';
  }
  const row = db.prepare('select name from groups where id = ?').get(id) as { name?: string } | undefined;
  return row?.name || 'Study group';
};

const map_share = (db: DatabaseSync, row: ShareRow): ShareRecord => {
  const owner = db.prepare('select display_name from users where id = ?').get(row.owner_user_id) as { display_name?: string } | undefined;
  return {
    id: row.id,
    resourceKind: row.resource_kind as ShareableKind,
    resourceId: row.resource_id,
    title: row.title,
    ownerId: row.owner_user_id,
    ownerName: owner?.display_name || 'Member',
    granteeType: row.grantee_type === 'group' ? 'group' : 'user',
    granteeId: row.grantee_id,
    granteeName: grantee_name(db, row.grantee_type, row.grantee_id),
    permission: row.permission === 'editor' ? 'editor' : 'viewer',
    createdAt: Number(row.created_at),
  };
};

export const create_share = (userInput: PublicUser, rawInput: unknown, now = Date.now()): ShareRecord => {
  const input = object_input(rawInput);
  const resourceKind = read_enum(input, 'resourceKind', SHAREABLE_KINDS, { label: 'resourceKind' });
  const resourceId = read_string(input, 'resourceId', { max: 120 });
  const granteeType = read_enum(input, 'granteeType', ['user', 'group'] as const);
  const granteeId = read_string(input, 'granteeId', { max: 120 });
  const permission = read_enum(input, 'permission', ['viewer', 'editor'] as const, { optional: true, default: 'viewer' });
  const providedTitle = read_optional_string(input, 'title', { max: 160 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'share_create', user.id, 60, 10 * 60 * 1000, now);
    let title = '';
    let ownerKey: string | null = null;
    if (resourceKind === 'notebook' || resourceKind === 'artifact' || resourceKind === 'source') {
      const owned = resolve_workspace_ownership(db, user, resourceKind, resourceId);
      if (!owned) {
        const existingShare = db.prepare(
          `select 1 from shares where resource_kind = ? and resource_id = ? and revoked_at is null limit 1`
        ).get(resourceKind, resourceId);
        if (existingShare) throw forbidden('You do not own this resource.');
        throw not_found('Resource');
      }
      ownerKey = owned.ownerKey;
      title = owned.title;
    } else {
      const owned = resolve_collab_ownership(db, user, resourceKind, resourceId);
      if (!owned) {
        const exists = check_collab_resource_exists(db, resourceKind, resourceId);
        throw exists ? forbidden('You do not own this resource.') : not_found('Resource');
      }
      title = owned.title;
    }
    if (providedTitle) title = providedTitle;
    assert_content_approved([title], ['title']);
    if (resourceKind === 'doc') {
      const doc = db.prepare('select content from docs where id = ?').get(resourceId) as { content?: string } | undefined;
      if (doc) assert_content_approved([doc.content ?? ''], ['content']);
    } else if (resourceKind === 'graph') {
      const graphTexts = [
        ...(db.prepare('select label, description from graph_nodes where graph_id = ?').all(resourceId) as { label?: string; description?: string }[]).flatMap(row => [row.label ?? '', row.description ?? '']),
        ...(db.prepare('select label from graph_edges where graph_id = ?').all(resourceId) as { label?: string }[]).map(row => row.label ?? ''),
      ];
      if (graphTexts.length) assert_content_approved(graphTexts, graphTexts.map(() => 'graph'));
    } else if (resourceKind === 'deck') {
      const cardTexts = [
        ...(db.prepare('select question, answer, tag from deck_cards where deck_id = ?').all(resourceId) as { question?: string; answer?: string; tag?: string }[]).flatMap(row => [row.question ?? '', row.answer ?? '', row.tag ?? '']),
      ];
      if (cardTexts.length) assert_content_approved(cardTexts, cardTexts.map(() => 'card'));
    }
    let resolvedGranteeId = granteeId;
    if (granteeType === 'user') {
      let target: { id: string } | undefined;
      if (is_uuid(granteeId)) {
        const row = db.prepare('select id from users where id = ?').get(granteeId) as { id?: string } | undefined;
        target = row?.id ? { id: row.id } : undefined;
      } else {
        const found = find_user_by_username_in_db(db, granteeId);
        target = found ? { id: found.id } : undefined;
      }
      if (!target) throw not_found('Recipient user');
      if (target.id === user.id) throw bad_request('You cannot share a resource with yourself.');
      resolvedGranteeId = target.id;
    } else {
      if (!is_uuid(granteeId)) throw bad_request('invalid granteeId');
      const group = db.prepare('select id, moderation_state from groups where id = ?').get(granteeId) as { id?: string; moderation_state?: string } | undefined;
      if (!group || group.moderation_state === 'removed') throw not_found('Recipient study group');
      const member = db.prepare('select 1 from group_members where group_id = ? and user_id = ?').get(granteeId, user.id);
      if (!member && !is_platform_moderator(user)) throw forbidden('You can only share with groups you belong to.');
    }
    const existing = db.prepare(
      `select * from shares where resource_kind = ? and resource_id = ? and grantee_type = ? and grantee_id = ? and revoked_at is null`
    ).get(resourceKind, resourceId, granteeType, resolvedGranteeId) as ShareRow | undefined;
    if (existing) {
      db.prepare('update shares set permission = ?, title = ?, owner_key = ? where id = ?').run(permission, title, ownerKey, existing.id);
      record_audit(db, user.id, 'share.updated', resourceKind, resourceId, { shareId: existing.id, permission }, now);
      return map_share(db, { ...existing, permission, title, owner_key: ownerKey });
    }
    const id = new_id();
    db.prepare(
      `insert into shares (id, resource_kind, resource_id, owner_user_id, owner_key, title, grantee_type, grantee_id, permission, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, resourceKind, resourceId, user.id, ownerKey, title, granteeType, resolvedGranteeId, permission, now);
    record_audit(db, user.id, 'share.created', resourceKind, resourceId, { shareId: id, granteeType, granteeId: resolvedGranteeId, permission }, now);
    const row = db.prepare('select * from shares where id = ?').get(id) as ShareRow;
    return map_share(db, row);
  }));
};

const check_collab_resource_exists = (db: DatabaseSync, kind: ShareableKind, id: string): boolean => {
  if (!is_uuid(id)) return false;
  if (kind === 'deck') return !!db.prepare('select 1 from decks where id = ?').get(id);
  if (kind === 'doc') return !!db.prepare('select 1 from docs where id = ?').get(id);
  if (kind === 'graph') return !!db.prepare('select 1 from graphs where id = ?').get(id);
  if (kind === 'course' || kind === 'template') return !!db.prepare('select 1 from library_items where id = ? and kind = ?').get(id, kind);
  return false;
};

export const list_shares = (userInput: PublicUser, now = Date.now()): { outgoing: ShareRecord[]; incoming: ShareRecord[] } => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const outgoingRows = db.prepare(
      'select * from shares where owner_user_id = ? and revoked_at is null order by created_at desc limit 200'
    ).all(user.id) as ShareRow[];
    const incomingRows = db.prepare(
      `select * from shares
       where revoked_at is null
         and ((grantee_type = 'user' and grantee_id = ?)
           or (grantee_type = 'group' and grantee_id in (select group_id from group_members where user_id = ?)))
       order by created_at desc limit 200`
    ).all(user.id, user.id) as ShareRow[];
    return {
      outgoing: outgoingRows.map(row => map_share(db, row)),
      incoming: incomingRows.map(row => map_share(db, row)),
    };
  });
};

export const revoke_share = (userInput: PublicUser, shareId: string, now = Date.now()): { revoked: true; id: string } => {
  if (!is_uuid(shareId)) throw not_found('Share');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = db.prepare('select * from shares where id = ?').get(shareId) as ShareRow | undefined;
    if (!row) throw not_found('Share');
    if (row.owner_user_id !== user.id) throw forbidden('Only the resource owner can revoke this share.');
    if (row.revoked_at !== null) throw not_found('Share');
    db.prepare('update shares set revoked_at = ? where id = ?').run(now, shareId);
    record_audit(db, user.id, 'share.revoked', row.resource_kind, row.resource_id, { shareId }, now);
    return { revoked: true as const, id: shareId };
  }));
};

export const active_share_permission = (
  db: DatabaseSync,
  user: PublicUser,
  kind: string,
  resourceId: string
): Permission | null => {
  const row = db.prepare(
    `select permission from shares
     where resource_kind = ? and resource_id = ? and revoked_at is null
       and ((grantee_type = 'user' and grantee_id = ?)
         or (grantee_type = 'group' and grantee_id in (select group_id from group_members where user_id = ?)))
     order by case permission when 'editor' then 2 else 1 end desc limit 1`
  ).get(kind, resourceId, user.id, user.id) as { permission?: string } | undefined;
  if (row?.permission === 'editor') return 'editor';
  if (row?.permission === 'viewer') return 'viewer';
  return null;
};

export type WorkspaceResourceAccess = {
  kind: 'notebook' | 'artifact' | 'source';
  resourceId: string;
  title: string;
  permission: Permission | 'owner';
  data: unknown;
};

export const read_workspace_shared_resource = (
  userInput: PublicUser,
  kind: string,
  resourceId: string,
  now = Date.now()
): WorkspaceResourceAccess => {
  if (!WORKSPACE_RESOURCE_KINDS.includes(kind as ShareableKind)) throw bad_request('invalid workspace resource kind');
  if (!is_uuid(resourceId)) throw not_found('Resource');
  const resourceKind = kind as 'notebook' | 'artifact' | 'source';
  return with_db(db => {
    const user = require_active(userInput, now);
    for (const ownerKey of list_workspace_owner_keys(db, user.id)) {
      const meta = workspace_resource_meta(ownerKey, resourceKind, resourceId);
      if (meta) {
        const data = read_workspace_payload(resourceKind, ownerKey, resourceId);
        return { kind: resourceKind, resourceId, title: meta.title, permission: 'owner' as const, data };
      }
    }
    const share = db.prepare(
      `select * from shares
       where resource_kind = ? and resource_id = ? and revoked_at is null
         and ((grantee_type = 'user' and grantee_id = ?)
           or (grantee_type = 'group' and grantee_id in (select group_id from group_members where user_id = ?)))
       order by case permission when 'editor' then 2 else 1 end desc limit 1`
    ).get(resourceKind, resourceId, user.id, user.id) as ShareRow | undefined;
    if (!share) {
      const anyShare = db.prepare('select 1 from shares where resource_kind = ? and resource_id = ? and revoked_at is null limit 1').get(resourceKind, resourceId);
      if (anyShare) throw forbidden('You do not have access to this shared resource.');
      throw not_found('Resource');
    }
    let ownerKey = share.owner_key;
    let meta = ownerKey ? workspace_resource_meta(ownerKey, resourceKind, resourceId) : null;
    let resolvedKey = ownerKey || '';
    if (!meta) {
      for (const key of list_workspace_owner_keys(db, share.owner_user_id)) {
        const candidate = workspace_resource_meta(key, resourceKind, resourceId);
        if (candidate) {
          meta = candidate;
          resolvedKey = key;
          break;
        }
      }
    }
    if (!meta) throw not_found('Resource');
    const permission: Permission = share.permission === 'editor' ? 'editor' : 'viewer';
    const data = read_workspace_payload(resourceKind, resolvedKey, resourceId);
    return { kind: resourceKind, resourceId, title: meta.title, permission, data };
  });
};

const read_workspace_payload = (kind: 'notebook' | 'artifact' | 'source', ownerKey: string, resourceId: string): unknown => {
  try {
    if (kind === 'notebook') {
      const detail = get_notebook_detail(ownerKey, resourceId);
      if (!detail) throw not_found('Notebook');
      return detail;
    }
    if (kind === 'artifact') return get_artifact(ownerKey, resourceId);
    const source = get_source_record(ownerKey, resourceId);
    if (!source) throw not_found('Source');
    return source;
  } catch (err) {
    if (err instanceof Error && (err.name === 'WorkspaceError' || /not found/i.test(err.message))) throw not_found('Resource');
    throw err;
  }
};

export const share_can_access = (user: PublicUser, kind: ShareableKind, resourceId: string, required: Permission = 'viewer'): boolean => {
  return with_db(db => permission_satisfies(active_share_permission(db, user, kind, resourceId), required));
};

export const validates_share_permission = (raw: unknown): Permission =>
  read_enum(object_input(raw), 'permission', ['viewer', 'editor'] as const, { optional: true, default: 'viewer' });

export const SHARE_HELPERS = { conflict, parse_auth_input };
