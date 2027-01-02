import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { bad_request, forbidden, not_found } from './errors.ts';
import { with_db, with_tx } from './db.ts';
import {
  classroom_role,
  group_role,
  is_platform_moderator,
  require_active,
  require_classroom_owner,
  require_classroom_teacher,
  require_group_manager,
} from './acl.ts';
import { record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import { is_uuid, object_input, read_enum, read_int, read_optional_int, read_string } from './validate.ts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

export type InviteKind = 'group' | 'classroom';

export type InviteRecord = {
  code: string;
  kind: InviteKind;
  targetId: string;
  role: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number | null;
  maxUses: number;
  uses: number;
  revokedAt: number | null;
  active: boolean;
};

const generate_code = (db: DatabaseSync): string => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = randomBytes(CODE_LENGTH);
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    const exists = db.prepare('select 1 from invite_codes where code = ?').get(code);
    if (!exists) return code;
  }
  throw new Error('unable to allocate invite code');
};

const map_invite = (row: Record<string, unknown>, now = Date.now()): InviteRecord => {
  const expiresAt = row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at);
  const revokedAt = row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at);
  const uses = Number(row.uses ?? 0);
  const maxUses = Number(row.max_uses ?? 1);
  const active = revokedAt === null && (expiresAt === null || expiresAt > now) && uses < maxUses;
  return {
    code: String(row.code),
    kind: row.kind === 'classroom' ? 'classroom' : 'group',
    targetId: String(row.target_id),
    role: String(row.role),
    createdBy: String(row.created_by),
    createdAt: Number(row.created_at),
    expiresAt,
    maxUses,
    uses,
    revokedAt,
    active,
  };
};

const assert_target_manager = (
  db: DatabaseSync,
  user: PublicUser,
  kind: InviteKind,
  targetId: string,
  role: string,
  now: number
): void => {
  if (kind === 'group') {
    if (!is_uuid(targetId)) throw not_found('Study group');
    const { role: actorRole } = require_group_manager(db, user, targetId, now);
    if (!['editor', 'viewer', 'moderator'].includes(role)) throw bad_request('Group invites can grant editor, viewer or moderator access.');
    if (role === 'moderator' && actorRole !== 'owner') throw forbidden('Only the group owner can invite moderators.');
    return;
  }
  if (!is_uuid(targetId)) throw not_found('Classroom');
  const { classroom, role: actorRole } = require_classroom_teacher(db, user, targetId, now);
  if (classroom.archived_at) throw bad_request('Classroom is archived');
  if (!['viewer', 'teacher'].includes(role)) throw bad_request('Classroom invites can grant student (viewer) or teacher access.');
  if (role === 'teacher' && actorRole !== 'owner') throw forbidden('Only the classroom owner can invite teachers.');
};

export const create_invite = (userInput: PublicUser, rawInput: unknown, now = Date.now()): InviteRecord => {
  const input = object_input(rawInput);
  const kind = read_enum(input, 'kind', ['group', 'classroom'] as const, { optional: true, default: 'group' });
  const targetId = read_string(input, 'targetId', { max: 120 });
  const defaultRole = kind === 'classroom' ? 'viewer' : 'viewer';
  const role = read_string(input, 'role', { optional: true, max: 30, default: defaultRole });
  const expiresInMinutes = read_int(input, 'expiresInMinutes', { min: 1, max: 43200, optional: true, default: 1440 });
  const maxUses = read_int(input, 'maxUses', { min: 1, max: 1000, optional: true, default: 10 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    assert_target_manager(db, user, kind, targetId, role, now);
    enforce_rate_limit(db, 'invite_create', user.id, 60, 10 * 60 * 1000, now);
    const code = generate_code(db);
    const expiresAt = now + expiresInMinutes * 60000;
    db.prepare(
      `insert into invite_codes (code, kind, target_id, role, created_by, created_at, expires_at, max_uses, uses)
       values (?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(code, kind, targetId, role, user.id, now, expiresAt, maxUses);
    record_audit(db, user.id, 'invite.created', kind, targetId, { code, role, expiresAt, maxUses }, now);
    const row = db.prepare('select * from invite_codes where code = ?').get(code) as Record<string, unknown>;
    return map_invite(row, now);
  }));
};

export type InviteRedemption = {
  kind: InviteKind;
  targetId: string;
  role: string;
  alreadyMember: boolean;
  code: string;
};

export const redeem_invite = (userInput: PublicUser, rawInput: unknown, now = Date.now()): InviteRedemption => {
  const code = typeof rawInput === 'string'
    ? rawInput.trim().toUpperCase()
    : read_string(object_input(rawInput), 'code', { max: 32 }).toUpperCase();
  if (!code) throw bad_request('invite code is required');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'invite_redeem', user.id, 30, 10 * 60 * 1000, now);
    const row = db.prepare('select * from invite_codes where code = ?').get(code) as Record<string, unknown> | undefined;
    if (!row) throw not_found('Invite code');
    const invite = map_invite(row, now);
    if (invite.revokedAt !== null) throw bad_request('This invite code has been revoked.');
    if (invite.expiresAt !== null && invite.expiresAt <= now) throw bad_request('This invite code has expired.');
    if (invite.uses >= invite.maxUses) throw bad_request('This invite code has reached its use limit.');
    if (invite.kind === 'group') {
      const group = db.prepare('select * from groups where id = ?').get(invite.targetId) as Record<string, unknown> | undefined;
      if (!group || group.moderation_state === 'removed') throw not_found('Study group');
      const existing = group_role(db, invite.targetId, user.id);
      if (existing) {
        return { kind: 'group', targetId: invite.targetId, role: existing, alreadyMember: true, code };
      }
      const role = ['editor', 'viewer', 'moderator'].includes(invite.role) ? invite.role : 'viewer';
      db.prepare('insert into group_members (group_id, user_id, role, joined_at) values (?, ?, ?, ?)').run(invite.targetId, user.id, role, now);
      db.prepare('update invite_codes set uses = uses + 1 where code = ?').run(code);
      record_audit(db, user.id, 'invite.redeemed', 'group', invite.targetId, { code, role }, now);
      return { kind: 'group', targetId: invite.targetId, role, alreadyMember: false, code };
    }
    const classroom = db.prepare('select * from classrooms where id = ?').get(invite.targetId) as Record<string, unknown> | undefined;
    if (!classroom || classroom.moderation_state === 'removed') throw not_found('Classroom');
    if (classroom.archived_at) throw bad_request('Classroom is archived.');
    const existing = classroom_role(db, invite.targetId, user.id);
    if (existing) {
      return { kind: 'classroom', targetId: invite.targetId, role: existing, alreadyMember: true, code };
    }
    const role = invite.role === 'teacher' ? 'teacher' : 'viewer';
    db.prepare('insert into classroom_members (classroom_id, user_id, role, joined_at) values (?, ?, ?, ?)').run(invite.targetId, user.id, role, now);
    db.prepare('update invite_codes set uses = uses + 1 where code = ?').run(code);
    record_audit(db, user.id, 'invite.redeemed', 'classroom', invite.targetId, { code, role }, now);
    return { kind: 'classroom', targetId: invite.targetId, role, alreadyMember: false, code };
  }));
};

export const list_invites = (userInput: PublicUser, kind: InviteKind, targetId: string, now = Date.now()): InviteRecord[] => {
  return with_db(db => {
    const user = require_active(userInput, now);
    if (kind === 'group') {
      if (!is_uuid(targetId)) throw not_found('Study group');
      require_group_manager(db, user, targetId, now);
    } else {
      if (!is_uuid(targetId)) throw not_found('Classroom');
      require_classroom_teacher(db, user, targetId, now);
    }
    const rows = db.prepare('select * from invite_codes where kind = ? and target_id = ? order by created_at desc limit 100').all(kind, targetId) as Record<string, unknown>[];
    return rows.map(row => map_invite(row, now));
  });
};

export const revoke_invite = (userInput: PublicUser, rawCode: string, now = Date.now()): { revoked: true; code: string } => {
  const code = rawCode.trim().toUpperCase();
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = db.prepare('select * from invite_codes where code = ?').get(code) as Record<string, unknown> | undefined;
    if (!row) throw not_found('Invite code');
    const invite = map_invite(row, now);
    if (invite.kind === 'group') {
      if (!is_uuid(invite.targetId)) throw not_found('Study group');
      require_group_manager(db, user, invite.targetId, now);
    } else {
      if (!is_uuid(invite.targetId)) throw not_found('Classroom');
      require_classroom_teacher(db, user, invite.targetId, now);
    }
    if (invite.revokedAt === null) {
      db.prepare('update invite_codes set revoked_at = ? where code = ?').run(now, code);
      record_audit(db, user.id, 'invite.revoked', invite.kind, invite.targetId, { code }, now);
    }
    return { revoked: true as const, code };
  }));
};

export const invite_roles_for_kind = (kind: InviteKind) =>
  kind === 'classroom' ? (['viewer', 'teacher'] as const) : (['viewer', 'editor', 'moderator'] as const);

export const is_invite_expired = (invite: Pick<InviteRecord, 'expiresAt'>, now = Date.now()): boolean =>
  invite.expiresAt !== null && invite.expiresAt <= now;

export const INVITE_UNUSED_HELPERS = { read_optional_int, is_platform_moderator, require_classroom_owner };
