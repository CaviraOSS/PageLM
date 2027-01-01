import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, with_db, with_tx } from './db.ts';
import {
  GROUP_ROLES,
  can_manage_group_role,
  is_platform_moderator,
  require_active,
  require_group_editor,
  require_group_manager,
  require_group_membership,
  group_role,
  type GroupRole,
  type GroupRow,
  type ResourceRole,
} from './acl.ts';
import { assert_content_approved, record_audit } from './moderation.ts';
import { find_user_by_username_in_db, get_user_with_db, type PublicUser } from './auth.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import {
  is_uuid,
  object_input,
  read_enum,
  read_optional_string,
  read_string,
  sanitize_inline,
} from './validate.ts';

export type GroupMember = {
  userId: string;
  username: string;
  displayName: string;
  role: GroupRole;
  joinedAt: number;
};

export type GroupSummary = {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  visibility: 'private' | 'invite';
  moderationState: string;
  role: GroupRole;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
};

export type GroupDetail = GroupSummary & {
  members: GroupMember[];
  canManage: boolean;
};

const map_group_summary = (row: Record<string, unknown>, role: GroupRole, memberCount: number): GroupSummary => ({
  id: String(row.id),
  ownerId: String(row.owner_id),
  name: String(row.name),
  description: String(row.description ?? ''),
  visibility: row.visibility === 'invite' ? 'invite' : 'private',
  moderationState: String(row.moderation_state ?? 'approved'),
  role,
  memberCount,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const group_members = (db: DatabaseSync, groupId: string): GroupMember[] => {
  const rows = db.prepare(
    `select gm.user_id, gm.role, gm.joined_at, u.username, u.display_name
     from group_members gm join users u on u.id = gm.user_id
     where gm.group_id = ? order by
       case gm.role when 'owner' then 0 when 'moderator' then 1 when 'teacher' then 2 when 'editor' then 3 else 4 end,
       gm.joined_at asc`
  ).all(groupId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: String(row.user_id),
    username: String(row.username ?? ''),
    displayName: String(row.display_name ?? ''),
    role: (GROUP_ROLES as readonly string[]).includes(String(row.role)) ? (String(row.role) as GroupRole) : 'viewer',
    joinedAt: Number(row.joined_at),
  }));
};

const group_detail_in_db = (db: DatabaseSync, group: GroupRow, user: PublicUser): GroupDetail => {
  const role = group_role(db, group.id, user.id) ?? 'viewer';
  const memberCount = Number((db.prepare('select count(*) as n from group_members where group_id = ?').get(group.id) as { n?: number })?.n ?? 0);
  const canManage = role === 'owner' || role === 'moderator' || group.owner_id === user.id;
  return { ...map_group_summary(group as unknown as Record<string, unknown>, role, memberCount), members: group_members(db, group.id), canManage };
};

export const create_group = (userInput: PublicUser, rawInput: unknown, now = Date.now()): GroupDetail => {
  const input = object_input(rawInput);
  const name = read_string(input, 'name', { min: 2, max: 80 });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 1200, default: '' });
  const visibility = read_enum(input, 'visibility', ['private', 'invite'] as const, { optional: true, default: 'private' });
  assert_content_approved([name, description], ['name', 'description']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'group_create', user.id, 20, 10 * 60 * 1000, now);
    const id = new_id();
    db.prepare(
      `insert into groups (id, owner_id, name, description, visibility, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, 'approved', ?, ?)`
    ).run(id, user.id, name, description, visibility, now, now);
    db.prepare('insert into group_members (group_id, user_id, role, joined_at) values (?, ?, ?, ?)').run(id, user.id, 'owner', now);
    record_audit(db, user.id, 'group.created', 'group', id, { name }, now);
    const group = db.prepare('select * from groups where id = ?').get(id) as GroupRow;
    return group_detail_in_db(db, group, user);
  }));
};

export const list_groups = (userInput: PublicUser): GroupSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const rows = db.prepare(
      `select g.*, gm.role as member_role,
         (select count(*) from group_members m where m.group_id = g.id) as member_count
       from groups g
       join group_members gm on gm.group_id = g.id and gm.user_id = ?
       where (g.moderation_state = 'approved' or g.owner_id = ? or ? = 1)
       order by g.updated_at desc limit 200`
    ).all(user.id, user.id, is_platform_moderator(user) ? 1 : 0) as Record<string, unknown>[];
    return rows.map(row => map_group_summary(row, (row.member_role as GroupRole) || 'viewer', Number(row.member_count ?? 0)));
  });
};

export const get_group = (userInput: PublicUser, groupId: string): GroupDetail => {
  if (!is_uuid(groupId)) throw not_found('Study group');
  return with_db(db => {
    const user = require_active(userInput);
    const group = db.prepare('select * from groups where id = ?').get(groupId) as GroupRow | undefined;
    if (!group) throw not_found('Study group');
    const role = group_role(db, groupId, user.id);
    if (!role && !is_platform_moderator(user)) throw forbidden('You are not a member of this study group.');
    if (group.moderation_state !== 'approved' && group.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Study group');
    return group_detail_in_db(db, group, user);
  });
};

export const update_group = (userInput: PublicUser, groupId: string, rawInput: unknown, now = Date.now()): GroupDetail => {
  if (!is_uuid(groupId)) throw not_found('Study group');
  const input = object_input(rawInput);
  const name = read_optional_string(input, 'name', { min: 2, max: 80 });
  const description = read_optional_string(input, 'description', { multiline: true, max: 1200 });
  const visibility = input.visibility === undefined ? undefined : read_enum(input, 'visibility', ['private', 'invite'] as const);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const { group } = require_group_manager(db, user, groupId, now);
    assert_content_approved([name ?? group.name, description ?? group.description], ['name', 'description']);
    db.prepare('update groups set name = ?, description = ?, visibility = ?, updated_at = ? where id = ?').run(
      name ?? group.name,
      description ?? group.description,
      visibility ?? group.visibility,
      now,
      groupId
    );
    record_audit(db, user.id, 'group.updated', 'group', groupId, {}, now);
    const updated = db.prepare('select * from groups where id = ?').get(groupId) as GroupRow;
    return group_detail_in_db(db, updated, user);
  }));
};

export const delete_group = (userInput: PublicUser, groupId: string, now = Date.now()): { deleted: true } => {
  if (!is_uuid(groupId)) throw not_found('Study group');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const group = db.prepare('select * from groups where id = ?').get(groupId) as GroupRow | undefined;
    if (!group) throw not_found('Study group');
    if (group.owner_id !== user.id) throw forbidden('Only the study group owner can delete it.');
    db.prepare('delete from groups where id = ?').run(groupId);
    record_audit(db, user.id, 'group.deleted', 'group', groupId, { name: group.name }, now);
    return { deleted: true as const };
  }));
};

export const add_group_member = (
  userInput: PublicUser,
  groupId: string,
  rawInput: unknown,
  now = Date.now()
): GroupMember => {
  if (!is_uuid(groupId)) throw not_found('Study group');
  const input = object_input(rawInput);
  const username = read_optional_string(input, 'username', { max: 64 });
  const userIdInput = read_optional_string(input, 'userId', { max: 120 });
  const requestedRole = read_enum(input, 'role', ['moderator', 'editor', 'viewer', 'teacher'] as const, { optional: true, default: 'viewer' });
  if (!username && !userIdInput) throw bad_request('username or userId is required');
  return with_db(db => with_tx(db, () => {
    const actor = require_active(userInput, now);
    const { group, role: actorRole } = require_group_manager(db, actor, groupId, now);
    if (requestedRole === 'moderator' && actorRole !== 'owner') throw forbidden('Only the group owner can appoint moderators.');
    const target = username ? find_user_by_username_in_db(db, username) : get_user_with_db(db, userIdInput!);
    if (!target) throw not_found('User');
    if (target.id === group.owner_id) throw conflict('The group owner is already a member.');
    const existing = db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, target.id) as { role?: string } | undefined;
    if (existing) {
      if (existing.role === 'owner') throw conflict('Cannot change the group owner role.');
      if (!can_manage_group_role(actorRole, existing.role as ResourceRole) && actorRole !== 'owner') throw forbidden('You cannot change this member role.');
      if (!can_manage_group_role(actorRole, requestedRole) && actorRole !== 'owner') throw forbidden('You cannot assign this role.');
      db.prepare('update group_members set role = ? where group_id = ? and user_id = ?').run(requestedRole, groupId, target.id);
      record_audit(db, actor.id, 'group.member_role_updated', 'group', groupId, { userId: target.id, role: requestedRole }, now);
    } else {
      if (!can_manage_group_role(actorRole, requestedRole)) throw forbidden('You cannot assign this role.');
      db.prepare('insert into group_members (group_id, user_id, role, joined_at) values (?, ?, ?, ?)').run(groupId, target.id, requestedRole, now);
      record_audit(db, actor.id, 'group.member_added', 'group', groupId, { userId: target.id, role: requestedRole }, now);
    }
    void group;
    return { userId: target.id, username: target.username, displayName: target.displayName, role: requestedRole, joinedAt: now };
  }));
};

export const update_group_member = (
  userInput: PublicUser,
  groupId: string,
  memberUserId: string,
  rawInput: unknown,
  now = Date.now()
): GroupMember => {
  const input = object_input(rawInput);
  return add_group_member(userInput, groupId, { userId: memberUserId, role: input.role }, now);
};

export const remove_group_member = (
  userInput: PublicUser,
  groupId: string,
  memberUserId: string,
  now = Date.now()
): { removed: true; left: boolean } => {
  if (!is_uuid(groupId)) throw not_found('Study group');
  return with_db(db => with_tx(db, () => {
    const actor = require_active(userInput, now);
    const group = db.prepare('select * from groups where id = ?').get(groupId) as GroupRow | undefined;
    if (!group) throw not_found('Study group');
    if (group.owner_id === memberUserId) throw bad_request('The group owner cannot be removed. Delete the group instead.');
    const targetRow = db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, memberUserId) as { role?: string } | undefined;
    if (!targetRow) throw not_found('Group member');
    const actorRole = group_role(db, groupId, actor.id);
    const leaving = actor.id === memberUserId;
    if (!leaving) {
      if (!actorRole || !['owner', 'moderator'].includes(actorRole)) throw forbidden('Only group owners or moderators can remove members.');
      if (targetRow.role === 'owner') throw forbidden('The group owner cannot be removed.');
      if (actorRole !== 'owner' && !can_manage_group_role(actorRole, targetRow.role as ResourceRole)) throw forbidden('You cannot remove this member.');
    }
    db.prepare('delete from group_members where group_id = ? and user_id = ?').run(groupId, memberUserId);
    record_audit(db, actor.id, leaving ? 'group.member_left' : 'group.member_removed', 'group', groupId, { userId: memberUserId }, now);
    return { removed: true as const, left: leaving };
  }));
};

export const add_member_by_username = bad_request;
export const sanitize_group_name = sanitize_inline;
