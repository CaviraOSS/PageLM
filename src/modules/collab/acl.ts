import type { DatabaseSync } from 'node:sqlite';
import { forbidden, not_found } from './errors.ts';
import { require_active_user, type PublicUser } from './auth.ts';

export const RESOURCE_ROLES = ['owner', 'teacher', 'moderator', 'editor', 'viewer'] as const;
export type ResourceRole = (typeof RESOURCE_ROLES)[number];

export const GROUP_ROLES = ['owner', 'teacher', 'moderator', 'editor', 'viewer'] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export const CLASSROOM_ROLES = ['owner', 'teacher', 'viewer'] as const;
export type ClassroomRole = (typeof CLASSROOM_ROLES)[number];

export const ROLE_RANK: Record<ResourceRole, number> = { viewer: 1, editor: 2, teacher: 3, moderator: 3, owner: 4 };

export type Permission = 'viewer' | 'editor';

export const is_platform_moderator = (user: Pick<PublicUser, 'role'> | null | undefined): boolean =>
  !!user && (user.role === 'moderator' || user.role === 'admin');

export const is_admin = (user: Pick<PublicUser, 'role'> | null | undefined): boolean => !!user && user.role === 'admin';

export const require_active = (user: PublicUser | null | undefined, now = Date.now()): PublicUser => require_active_user(user, now);

export const require_platform_moderator = (user: PublicUser | null | undefined, now = Date.now()): PublicUser => {
  const active = require_active(user, now);
  if (!is_platform_moderator(active)) throw forbidden('Moderator permissions are required.');
  return active;
};

export const require_admin = (user: PublicUser | null | undefined, now = Date.now()): PublicUser => {
  const active = require_active(user, now);
  if (!is_admin(active)) throw forbidden('Administrator permissions are required.');
  return active;
};

export type GroupRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  visibility: string;
  moderation_state: string;
  created_at: number;
  updated_at: number;
};

export type ClassroomRow = {
  id: string;
  owner_id: string;
  name: string;
  subject: string;
  description: string;
  join_code: string;
  moderation_state: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
};

export const group_role = (db: DatabaseSync, groupId: string, userId: string): ResourceRole | null => {
  const group = db.prepare('select owner_id from groups where id = ?').get(groupId) as { owner_id?: string } | undefined;
  if (!group) return null;
  if (group.owner_id === userId) return 'owner';
  const member = db.prepare('select role from group_members where group_id = ? and user_id = ?').get(groupId, userId) as { role?: string } | undefined;
  if (!member) return null;
  if (!member.role || !(RESOURCE_ROLES as readonly string[]).includes(member.role)) return 'viewer';
  return member.role as ResourceRole;
};

export const require_group_membership = (
  db: DatabaseSync,
  user: PublicUser,
  groupId: string,
  now = Date.now()
): { group: GroupRow; role: ResourceRole } => {
  const active = require_active(user, now);
  const group = db.prepare('select * from groups where id = ?').get(groupId) as GroupRow | undefined;
  if (!group) throw not_found('Study group');
  const role = group_role(db, groupId, active.id);
  if (!role) throw forbidden('You are not a member of this study group.');
  if (group.moderation_state !== 'approved' && group.owner_id !== active.id && !is_platform_moderator(active)) {
    throw not_found('Study group');
  }
  return { group, role };
};

export const require_group_editor = (
  db: DatabaseSync,
  user: PublicUser,
  groupId: string,
  now = Date.now()
): { group: GroupRow; role: ResourceRole } => {
  const membership = require_group_membership(db, user, groupId, now);
  if (!['owner', 'moderator', 'editor', 'teacher'].includes(membership.role)) throw forbidden('Editor access to this study group is required.');
  return membership;
};

export const require_group_manager = (
  db: DatabaseSync,
  user: PublicUser,
  groupId: string,
  now = Date.now()
): { group: GroupRow; role: ResourceRole } => {
  const membership = require_group_membership(db, user, groupId, now);
  if (!['owner', 'moderator'].includes(membership.role)) throw forbidden('Study group moderator or owner permissions are required.');
  return membership;
};

export const classroom_role = (db: DatabaseSync, classroomId: string, userId: string): ClassroomRole | null => {
  const classroom = db.prepare('select owner_id from classrooms where id = ?').get(classroomId) as { owner_id?: string } | undefined;
  if (!classroom) return null;
  if (classroom.owner_id === userId) return 'owner';
  const member = db.prepare('select role from classroom_members where classroom_id = ? and user_id = ?').get(classroomId, userId) as { role?: string } | undefined;
  if (!member) return null;
  if (!member.role || !(CLASSROOM_ROLES as readonly string[]).includes(member.role)) return 'viewer';
  return member.role as ClassroomRole;
};

export const classroom_row = (db: DatabaseSync, classroomId: string): ClassroomRow | undefined =>
  db.prepare('select * from classrooms where id = ?').get(classroomId) as ClassroomRow | undefined;

export const require_classroom_membership = (
  db: DatabaseSync,
  user: PublicUser,
  classroomId: string,
  now = Date.now()
): { classroom: ClassroomRow; role: ClassroomRole; isTeacher: boolean } => {
  const active = require_active(user, now);
  const classroom = classroom_row(db, classroomId);
  if (!classroom) throw not_found('Classroom');
  const role = classroom_role(db, classroomId, active.id);
  if (role) {
    if (classroom.moderation_state !== 'approved' && role !== 'owner' && !is_platform_moderator(active)) throw not_found('Classroom');
    return { classroom, role, isTeacher: role === 'owner' || role === 'teacher' };
  }
  if (is_platform_moderator(active)) {
    if (classroom.moderation_state !== 'approved') throw not_found('Classroom');
    return { classroom, role: 'teacher', isTeacher: true };
  }
  throw forbidden('You are not a member of this classroom.');
};

export const require_classroom_teacher = (
  db: DatabaseSync,
  user: PublicUser,
  classroomId: string,
  now = Date.now()
): { classroom: ClassroomRow; role: ClassroomRole } => {
  const active = require_active(user, now);
  const classroom = classroom_row(db, classroomId);
  if (!classroom) throw not_found('Classroom');
  if (classroom.moderation_state !== 'approved' && classroom.owner_id !== active.id && !is_platform_moderator(active)) throw not_found('Classroom');
  const role = classroom_role(db, classroomId, active.id);
  if (role !== 'owner' && role !== 'teacher' && !is_platform_moderator(active)) throw forbidden('Teacher permissions are required for this classroom.');
  return { classroom, role: role ?? 'teacher' };
};

export const require_classroom_owner = (
  db: DatabaseSync,
  user: PublicUser,
  classroomId: string,
  now = Date.now()
): ClassroomRow => {
  const active = require_active(user, now);
  const classroom = classroom_row(db, classroomId);
  if (!classroom) throw not_found('Classroom');
  if (classroom.owner_id !== active.id) throw forbidden('Only the classroom owner can perform this action.');
  return classroom;
};

export const user_group_ids = (db: DatabaseSync, userId: string): string[] => {
  const rows = db.prepare('select group_id from group_members where user_id = ?').all(userId) as { group_id: string }[];
  return rows.map(row => row.group_id);
};

export const share_permission_for_user = (
  db: DatabaseSync,
  user: PublicUser,
  resourceKind: string,
  resourceId: string
): Permission | null => {
  const row = db.prepare(
    `select permission from shares
     where resource_kind = ? and resource_id = ? and revoked_at is null
       and ((grantee_type = 'user' and grantee_id = ?)
         or (grantee_type = 'group' and grantee_id in (select group_id from group_members where user_id = ?)))
     order by case permission when 'editor' then 2 else 1 end desc
     limit 1`
  ).get(resourceKind, resourceId, user.id, user.id) as { permission?: string } | undefined;
  if (row?.permission === 'editor' || row?.permission === 'viewer') return row.permission;
  return null;
};

export type ResourceAccess = {
  userId: string;
  role: ResourceRole | null;
  source: 'owner' | 'group' | 'share' | 'platform' | null;
  canView: boolean;
  canEdit: boolean;
  canManage: boolean;
  canModerate: boolean;
};

export type ResourceDescriptor = {
  kind: string;
  resourceId: string;
  ownerId: string | null | undefined;
  groupId?: string | null;
};

export const resolve_resource_access = (
  db: DatabaseSync,
  user: PublicUser | null | undefined,
  resource: ResourceDescriptor,
  now = Date.now()
): ResourceAccess => {
  const base: ResourceAccess = { userId: user?.id ?? '', role: null, source: null, canView: false, canEdit: false, canManage: false, canModerate: false };
  if (!user) return base;
  if (user.suspendedAt !== null && (user.suspendedUntil === null || user.suspendedUntil > now)) return base;
  let bestRole: ResourceRole | null = null;
  let bestSource: ResourceAccess['source'] = null;
  let canView = false;
  let canEdit = false;
  let canManage = false;
  let canModerate = false;

  const consider = (role: ResourceRole, source: NonNullable<ResourceAccess['source']>, caps: { view?: boolean; edit?: boolean; manage?: boolean; moderate?: boolean }) => {
    if (!bestRole || ROLE_RANK[role] > ROLE_RANK[bestRole]) {
      bestRole = role;
      bestSource = source;
    }
    if (caps.view) canView = true;
    if (caps.edit) canEdit = true;
    if (caps.manage) canManage = true;
    if (caps.moderate) canModerate = true;
  };

  if (resource.ownerId && resource.ownerId === user.id) {
    consider('owner', 'owner', { view: true, edit: true, manage: true, moderate: true });
  }
  if (resource.groupId) {
    const role = group_role(db, resource.groupId, user.id);
    if (role === 'owner') consider('owner', 'group', { view: true, edit: true, manage: true, moderate: true });
    else if (role === 'moderator') consider('moderator', 'group', { view: true, edit: true, manage: true, moderate: true });
    else if (role === 'teacher') consider('teacher', 'group', { view: true, edit: true, moderate: true });
    else if (role === 'editor') consider('editor', 'group', { view: true, edit: true });
    else if (role === 'viewer') consider('viewer', 'group', { view: true });
  }
  const share = share_permission_for_user(db, user, resource.kind, resource.resourceId);
  if (share === 'editor') consider('editor', 'share', { view: true, edit: true });
  else if (share === 'viewer') consider('viewer', 'share', { view: true });
  if (is_platform_moderator(user)) {
    consider('moderator', 'platform', { view: true, moderate: true });
  }
  return { userId: user.id, role: bestRole, source: bestSource, canView, canEdit, canManage, canModerate };
};

export const require_resource_view = (
  db: DatabaseSync,
  user: PublicUser | null | undefined,
  resource: ResourceDescriptor,
  now = Date.now()
): ResourceAccess => {
  const active = require_active(user, now);
  const access = resolve_resource_access(db, active, resource, now);
  if (!access.canView) throw forbidden('You do not have access to this resource.');
  return access;
};

export const require_resource_edit = (
  db: DatabaseSync,
  user: PublicUser | null | undefined,
  resource: ResourceDescriptor,
  now = Date.now()
): ResourceAccess => {
  const active = require_active(user, now);
  const access = resolve_resource_access(db, active, resource, now);
  if (!access.canEdit) throw forbidden('Editor access to this resource is required.');
  return access;
};

export const require_resource_manage = (
  db: DatabaseSync,
  user: PublicUser | null | undefined,
  resource: ResourceDescriptor,
  now = Date.now()
): ResourceAccess => {
  const active = require_active(user, now);
  const access = resolve_resource_access(db, active, resource, now);
  if (!access.canManage) throw forbidden('Owner permissions are required for this resource.');
  return access;
};

export const require_resource_moderate = (
  db: DatabaseSync,
  user: PublicUser | null | undefined,
  resource: ResourceDescriptor,
  now = Date.now()
): ResourceAccess => {
  const active = require_active(user, now);
  const access = resolve_resource_access(db, active, resource, now);
  if (!access.canModerate) throw forbidden('Moderator permissions are required for this resource.');
  return access;
};

export const permission_satisfies = (actual: Permission | null, required: Permission): boolean => {
  if (required === 'viewer') return actual === 'viewer' || actual === 'editor';
  return actual === 'editor';
};

export const can_manage_group_role = (actorRole: ResourceRole, targetRole: ResourceRole): boolean => {
  if (actorRole === 'owner') return targetRole !== 'owner';
  if (actorRole === 'moderator') return targetRole === 'editor' || targetRole === 'viewer';
  return false;
};
