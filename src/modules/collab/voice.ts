import type { DatabaseSync } from 'node:sqlite';
import { bad_request, CollabError, forbidden, not_found } from './errors.ts';
import { new_id, with_db, with_tx } from './db.ts';
import {
  group_role,
  is_platform_moderator,
  require_active,
  require_group_editor,
} from './acl.ts';
import { assert_content_approved, can_view_moderated, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import { is_object, is_uuid, object_input, read_bool, read_int, read_optional_string, read_string, sanitize_inline } from './validate.ts';

const PARTICIPANT_STALE_MS = 120_000;
const SIGNAL_TTL_MS = 5 * 60_000;
const MAX_SIGNAL_BYTES = 16_384;

type VoiceRoomRow = {
  id: string;
  owner_id: string;
  group_id: string | null;
  session_id: string | null;
  title: string;
  moderation_state: string;
  created_at: number;
  updated_at: number;
};

export type VoiceParticipant = {
  userId: string;
  displayName: string;
  joinedAt: number;
  lastSeen: number;
  muted: boolean;
  mutedBy: string | null;
  isSelf?: boolean;
};

export type VoiceRoomSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  sessionId: string | null;
  title: string;
  moderationState: string;
  participantCount: number;
  createdAt: number;
  updatedAt: number;
};

export type VoiceRoomDetail = VoiceRoomSummary & {
  participants: VoiceParticipant[];
  canModerate: boolean;
  joined: boolean;
  serverNow: number;
};

export type VoiceSignal = {
  id: number;
  roomId: string;
  fromUserId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: Record<string, unknown>;
  createdAt: number;
};

const map_room = (row: VoiceRoomRow): Omit<VoiceRoomSummary, 'participantCount'> => ({
  id: row.id,
  ownerId: row.owner_id,
  groupId: row.group_id ?? null,
  sessionId: row.session_id ?? null,
  title: row.title,
  moderationState: row.moderation_state,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const cleanup_stale = (db: DatabaseSync, roomId: string, now: number) => {
  db.prepare('delete from voice_participants where room_id = ? and last_seen < ?').run(roomId, now - PARTICIPANT_STALE_MS);
  db.prepare('delete from voice_signals where room_id = ? and created_at < ?').run(roomId, now - SIGNAL_TTL_MS * 2);
  db.prepare('delete from voice_kicks where room_id = ? and expires_at <= ?').run(roomId, now);
};

const room_participants = (db: DatabaseSync, roomId: string, viewerId: string): VoiceParticipant[] => {
  const rows = db.prepare(
    `select p.*, coalesce(u.display_name, p.display_name) as current_name from voice_participants p
     left join users u on u.id = p.user_id where p.room_id = ? order by p.joined_at asc`
  ).all(roomId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: String(row.user_id),
    displayName: String(row.current_name ?? row.display_name ?? 'Member'),
    joinedAt: Number(row.joined_at),
    lastSeen: Number(row.last_seen),
    muted: Number(row.muted) === 1,
    mutedBy: row.muted_by ? String(row.muted_by) : null,
    isSelf: String(row.user_id) === viewerId,
  }));
};

const can_moderate_voice = (db: DatabaseSync, user: PublicUser, room: VoiceRoomRow): boolean => {
  if (is_platform_moderator(user)) return true;
  if (room.owner_id === user.id) return true;
  if (room.group_id) {
    const role = group_role(db, room.group_id, user.id);
    if (role === 'owner' || role === 'moderator') return true;
  }
  if (room.session_id) {
    const session = db.prepare('select owner_id, group_id from study_sessions where id = ?').get(room.session_id) as { owner_id?: string; group_id?: string | null } | undefined;
    if (session?.owner_id === user.id) return true;
    if (session?.group_id) {
      const role = group_role(db, session.group_id, user.id);
      if (role === 'owner' || role === 'moderator') return true;
    }
  }
  return false;
};

const can_view_room = (db: DatabaseSync, user: PublicUser, room: VoiceRoomRow): boolean => {
  if (is_platform_moderator(user)) return true;
  if (room.owner_id === user.id) return true;
  if (db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(room.id, user.id)) return true;
  if (room.group_id && group_role(db, room.group_id, user.id)) return true;
  return false;
};

const load_room = (db: DatabaseSync, user: PublicUser, roomId: string, now: number): VoiceRoomRow => {
  if (!is_uuid(roomId)) throw not_found('Voice room');
  const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
  if (!room) throw not_found('Voice room');
  if (room.moderation_state !== 'approved' && room.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Voice room');
  if (!can_view_room(db, user, room)) throw forbidden('You do not have access to this voice room.');
  cleanup_stale(db, room.id, now);
  return room;
};

const detail_from_db = (db: DatabaseSync, room: VoiceRoomRow, user: PublicUser, now: number): VoiceRoomDetail => {
  const participants = room_participants(db, room.id, user.id);
  return {
    ...map_room(room),
    participantCount: participants.length,
    participants,
    canModerate: can_moderate_voice(db, user, room),
    joined: participants.some(participant => participant.userId === user.id),
    serverNow: now,
  };
};

export const create_voice_room = (userInput: PublicUser, rawInput: unknown, now = Date.now()): VoiceRoomDetail => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 120 });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  const sessionId = read_optional_string(input, 'sessionId', { max: 120 });
  assert_content_approved([title], ['title']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'voice_room_create', user.id, 30, 10 * 60 * 1000, now);
    let resolvedGroup = groupId || null;
    if (sessionId) {
      if (!is_uuid(sessionId)) throw not_found('Study session');
      const session = db.prepare('select id, owner_id, group_id, moderation_state from study_sessions where id = ?').get(sessionId) as Record<string, unknown> | undefined;
      if (!session || session.moderation_state === 'removed') throw not_found('Study session');
      if (session.owner_id !== user.id && !is_platform_moderator(user)) {
        const groupRole = session.group_id ? group_role(db, String(session.group_id), user.id) : null;
        const joined = db.prepare('select 1 from study_participants where session_id = ? and user_id = ?').get(sessionId, user.id);
        if (!groupRole && !joined) throw forbidden('You do not have access to this study session.');
      }
      if (!resolvedGroup && session.group_id) resolvedGroup = String(session.group_id);
    }
    if (resolvedGroup) {
      if (!is_uuid(resolvedGroup)) throw not_found('Study group');
      require_group_editor(db, user, resolvedGroup, now);
    }
    const id = new_id();
    db.prepare(
      `insert into voice_rooms (id, owner_id, group_id, session_id, title, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, 'approved', ?, ?)`
    ).run(id, user.id, resolvedGroup, sessionId || null, title, now, now);
    db.prepare(
      'insert into voice_participants (room_id, user_id, display_name, joined_at, last_seen, muted) values (?, ?, ?, ?, ?, 0)'
    ).run(id, user.id, user.displayName, now, now);
    record_audit(db, user.id, 'voice_room.created', 'voice_room', id, { groupId: resolvedGroup, sessionId: sessionId || null }, now);
    const room = db.prepare('select * from voice_rooms where id = ?').get(id) as VoiceRoomRow;
    return detail_from_db(db, room, user, now);
  }));
};

export const list_voice_rooms = (userInput: PublicUser, query: { groupId?: string | null } = {}): VoiceRoomSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select r.* from voice_rooms r
       where (
         r.owner_id = ?
         or (r.group_id is not null and r.group_id in (select group_id from group_members where user_id = ?))
         or (r.group_id is null and exists (select 1 from voice_participants p where p.room_id = r.id and p.user_id = ?))
         or ? = 1
       )
       and (? is null or r.group_id = ?)
       order by r.updated_at desc limit 100`
    ).all(user.id, user.id, user.id, modFlag, query.groupId ?? null, query.groupId ?? null) as VoiceRoomRow[];
    const now = Date.now();
    const out: VoiceRoomSummary[] = [];
    for (const room of rows) {
      if (room.moderation_state !== 'approved' && room.owner_id !== user.id && !is_platform_moderator(user)) continue;
      cleanup_stale(db, room.id, now);
      const count = Number((db.prepare('select count(*) as n from voice_participants where room_id = ?').get(room.id) as { n?: number })?.n ?? 0);
      out.push({ ...map_room(room), participantCount: count });
    }
    return out;
  });
};

export const get_voice_room = (userInput: PublicUser, roomId: string, now = Date.now()): VoiceRoomDetail => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const room = load_room(db, user, roomId, now);
    return detail_from_db(db, room, user, now);
  }));
};

export const join_voice_room = (userInput: PublicUser, roomId: string, now = Date.now()): VoiceRoomDetail => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
    if (!room) throw not_found('Voice room');
    if (room.moderation_state !== 'approved' && room.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Voice room');
    if (room.group_id && !group_role(db, room.group_id, user.id) && !is_platform_moderator(user)) throw forbidden('You must be a member of this study group to join its voice room.');
    if (room.moderation_state === 'removed') throw not_found('Voice room');
    cleanup_stale(db, room.id, now);
    const kick = db.prepare('select expires_at, reason from voice_kicks where room_id = ? and user_id = ? and expires_at > ?').get(room.id, user.id, now) as { expires_at: number; reason?: string } | undefined;
    if (kick && room.owner_id !== user.id) {
      throw new CollabError('forbidden', kick.reason ? `You were removed from this voice room: ${kick.reason}` : 'You were removed from this voice room.', 403, {
        kicked: true,
        expiresAt: Number(kick.expires_at),
      });
    }
    const existing = db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(room.id, user.id);
    if (existing) {
      db.prepare('update voice_participants set last_seen = ?, display_name = ? where room_id = ? and user_id = ?').run(now, user.displayName, room.id, user.id);
    } else {
      db.prepare(
        'insert into voice_participants (room_id, user_id, display_name, joined_at, last_seen, muted) values (?, ?, ?, ?, ?, 0)'
      ).run(room.id, user.id, user.displayName, now, now);
    }
    return detail_from_db(db, room, user, now);
  }));
};

export const leave_voice_room = (userInput: PublicUser, roomId: string, now = Date.now()): { left: true; roomId: string } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select id from voice_rooms where id = ?').get(roomId) as { id?: string } | undefined;
    if (!room) throw not_found('Voice room');
    db.prepare('delete from voice_participants where room_id = ? and user_id = ?').run(roomId, user.id);
    db.prepare('delete from voice_signals where room_id = ? and (from_user_id = ? or to_user_id = ?)').run(roomId, user.id, user.id);
    return { left: true as const, roomId };
  }));
};

export const set_voice_mute = (
  userInput: PublicUser,
  roomId: string,
  rawInput: unknown,
  now = Date.now()
): { roomId: string; participant: VoiceParticipant } => {
  const input = object_input(rawInput);
  const targetUserId = read_string(input, 'userId', { max: 120 });
  const muted = read_bool(input, 'muted', true);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
    if (!room) throw not_found('Voice room');
    cleanup_stale(db, room.id, now);
    const target = db.prepare('select * from voice_participants where room_id = ? and user_id = ?').get(room.id, targetUserId) as Record<string, unknown> | undefined;
    if (!target) throw not_found('Room participant');
    const self = targetUserId === user.id;
    if (!self) {
      if (room.owner_id === targetUserId && !is_platform_moderator(user)) throw forbidden('Only a platform moderator can mute the room owner.');
      if (!can_moderate_voice(db, user, room)) throw forbidden('Only the room owner or group moderators can mute other participants.');
    } else {
      if (!db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(room.id, user.id)) {
        throw forbidden('Join the voice room first.');
      }
      const mutedBy = target.muted_by ? String(target.muted_by) : null;
      if (mutedBy && mutedBy !== user.id && !muted && !can_moderate_voice(db, user, room)) {
        throw forbidden('A moderator muted your microphone. Ask a moderator to unmute you.');
      }
    }
    db.prepare('update voice_participants set muted = ?, muted_by = ? where room_id = ? and user_id = ?').run(
      muted ? 1 : 0,
      muted && !self ? user.id : null,
      room.id,
      targetUserId
    );
    if (!self) record_audit(db, user.id, muted ? 'voice.muted' : 'voice.unmuted', 'voice_room', room.id, { userId: targetUserId }, now);
    const updated = room_participants(db, room.id, user.id).find(participant => participant.userId === targetUserId)!;
    return { roomId: room.id, participant: updated };
  }));
};

export const kick_voice_participant = (
  userInput: PublicUser,
  roomId: string,
  rawInput: unknown,
  now = Date.now()
): { kicked: true; userId: string; expiresAt: number } => {
  const input = object_input(rawInput);
  const targetUserId = read_string(input, 'userId', { max: 120 });
  const reason = read_string(input, 'reason', { optional: true, max: 200, default: '' });
  const minutes = read_int(input, 'minutes', { min: 1, max: 1440, optional: true, default: 15 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
    if (!room) throw not_found('Voice room');
    cleanup_stale(db, room.id, now);
    if (targetUserId === user.id) throw bad_request('Use leave instead of kicking yourself.');
    if (!can_moderate_voice(db, user, room)) throw forbidden('Only the room owner or group moderators can remove participants.');
    if (room.owner_id === targetUserId && !is_platform_moderator(user)) throw forbidden('Only a platform moderator can remove the room owner.');
    const target = db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(room.id, targetUserId);
    if (!target) throw not_found('Room participant');
    const expiresAt = now + minutes * 60000;
    db.prepare('delete from voice_participants where room_id = ? and user_id = ?').run(room.id, targetUserId);
    db.prepare('delete from voice_signals where room_id = ? and (from_user_id = ? or to_user_id = ?)').run(room.id, targetUserId, targetUserId);
    db.prepare(
      `insert into voice_kicks (room_id, user_id, kicked_by, created_at, expires_at, reason) values (?, ?, ?, ?, ?, ?)
       on conflict(room_id, user_id) do update set kicked_by = excluded.kicked_by, created_at = excluded.created_at,
         expires_at = excluded.expires_at, reason = excluded.reason`
    ).run(room.id, targetUserId, user.id, now, expiresAt, reason);
    record_audit(db, user.id, 'voice.kicked', 'voice_room', room.id, { userId: targetUserId, reason, expiresAt }, now);
    return { kicked: true as const, userId: targetUserId, expiresAt };
  }));
};

export const post_voice_signal = (
  userInput: PublicUser,
  roomId: string,
  rawInput: unknown,
  now = Date.now()
): { id: number; createdAt: number } => {
  const input = object_input(rawInput);
  const toUserId = read_string(input, 'to', { max: 120 });
  const type = read_string(input, 'type', { max: 20 });
  if (!['offer', 'answer', 'ice'].includes(type)) throw bad_request('signal type must be offer, answer or ice');
  if (!is_object(input.payload)) throw bad_request('signal payload must be an object');
  const payloadJson = JSON.stringify(input.payload);
  if (Buffer.byteLength(payloadJson, 'utf8') > MAX_SIGNAL_BYTES) throw bad_request('signal payload is too large');
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select id, moderation_state from voice_rooms where id = ?').get(roomId) as { id?: string; moderation_state?: string } | undefined;
    if (!room || room.moderation_state === 'removed') throw not_found('Voice room');
    const sender = db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(roomId, user.id);
    if (!sender) throw forbidden('Join the voice room before signaling.');
    if (toUserId === user.id) throw bad_request('cannot signal yourself');
    const recipient = db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(roomId, toUserId);
    if (!recipient) throw not_found('Recipient participant');
    enforce_rate_limit(db, `voice_signal:${roomId}`, user.id, 240, 60 * 1000, now);
    db.prepare('update voice_participants set last_seen = ? where room_id = ? and user_id = ?').run(now, roomId, user.id);
    const inserted = db.prepare(
      'insert into voice_signals (room_id, from_user_id, to_user_id, type, payload_json, created_at) values (?, ?, ?, ?, ?, ?)'
    ).run(roomId, user.id, toUserId, type, payloadJson, now);
    db.prepare('delete from voice_signals where room_id = ? and created_at < ?').run(roomId, now - SIGNAL_TTL_MS * 2);
    return { id: Number(inserted.lastInsertRowid), createdAt: now };
  }));
};

export const list_voice_signals = (
  userInput: PublicUser,
  roomId: string,
  since = 0,
  now = Date.now()
): { signals: VoiceSignal[]; serverNow: number } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
    if (!room || room.moderation_state === 'removed') throw not_found('Voice room');
    if (!can_view_room(db, user, room) && !can_moderate_voice(db, user, room)) throw forbidden('You do not have access to this voice room.');
    const participant = db.prepare('select 1 from voice_participants where room_id = ? and user_id = ?').get(roomId, user.id);
    if (!participant) throw forbidden('Join the voice room before polling signals.');
    const sinceId = Number.isInteger(since) && since > 0 ? since : 0;
    db.prepare('update voice_participants set last_seen = ? where room_id = ? and user_id = ?').run(now, roomId, user.id);
    const rows = db.prepare(
      `select * from voice_signals where room_id = ? and to_user_id = ? and id > ? and created_at >= ?
       order by id asc limit 200`
    ).all(roomId, user.id, sinceId, now - SIGNAL_TTL_MS) as Record<string, unknown>[];
    const signals: VoiceSignal[] = [];
    for (const row of rows) {
      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(String(row.payload_json));
        if (is_object(parsed)) payload = parsed;
      } catch {
        payload = {};
      }
      signals.push({
        id: Number(row.id),
        roomId,
        fromUserId: String(row.from_user_id),
        type: String(row.type) as VoiceSignal['type'],
        payload,
        createdAt: Number(row.created_at),
      });
    }
    return { signals, serverNow: now };
  }));
};

export const delete_voice_room = (userInput: PublicUser, roomId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(roomId)) throw not_found('Voice room');
    const room = db.prepare('select * from voice_rooms where id = ?').get(roomId) as VoiceRoomRow | undefined;
    if (!room) throw not_found('Voice room');
    const manageable = room.owner_id === user.id || is_platform_moderator(user) || (room.group_id ? ['owner', 'moderator'].includes(group_role(db, room.group_id, user.id) || '') : false);
    if (!manageable) throw forbidden('Only the room owner or group moderators can delete this room.');
    db.prepare('delete from voice_rooms where id = ?').run(roomId);
    record_audit(db, user.id, 'voice_room.deleted', 'voice_room', roomId, {}, now);
    return { deleted: true as const };
  }));
};

export const VOICE_HELPERS = { can_view_moderated, sanitize_inline };
