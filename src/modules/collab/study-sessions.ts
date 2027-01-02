import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, with_db, with_tx } from './db.ts';
import {
  group_role,
  is_platform_moderator,
  require_active,
  require_group_editor,
} from './acl.ts';
import { assert_content_approved, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import { is_uuid, object_input, read_bool, read_int, read_optional_string, read_string } from './validate.ts';

export type StudySessionState = 'idle' | 'running' | 'paused' | 'ended';
export type StudyPhase = 'focus' | 'break' | 'long_break';

type StudySessionRow = {
  id: string;
  owner_id: string;
  group_id: string | null;
  title: string;
  goal: string;
  focus_minutes: number;
  break_minutes: number;
  long_break_minutes: number;
  rounds: number;
  state: StudySessionState;
  phase: StudyPhase;
  phase_started_at: number | null;
  phase_ends_at: number | null;
  paused_remaining_ms: number | null;
  cycle: number;
  moderation_state: string;
  created_at: number;
  updated_at: number;
};

export type StudyParticipant = {
  userId: string;
  displayName: string;
  joinedAt: number;
  focusSeconds: number;
  goal: string;
  progressNote: string;
  checkinAt: number | null;
  completed: boolean;
  isOwner: boolean;
};

export type StudyCheckin = {
  id: number;
  userId: string;
  displayName: string;
  goal: string;
  note: string;
  focusSeconds: number;
  completed: boolean;
  createdAt: number;
};

export type StudySessionSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  goal: string;
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  rounds: number;
  state: StudySessionState;
  phase: StudyPhase;
  cycle: number;
  moderationState: string;
  remainingMs: number;
  phaseEndsAt: number | null;
  participantCount: number;
  createdAt: number;
  updatedAt: number;
};

export type StudySessionDetail = StudySessionSummary & {
  phaseStartedAt: number | null;
  pausedRemainingMs: number | null;
  myRole: 'owner' | 'controller' | 'participant' | 'viewer';
  canControl: boolean;
  joined: boolean;
  participants: StudyParticipant[];
  checkins: StudyCheckin[];
  serverNow: number;
};

const phase_duration_ms = (row: StudySessionRow, phase: StudyPhase): number => {
  if (phase === 'focus') return row.focus_minutes * 60000;
  if (phase === 'long_break') return row.long_break_minutes * 60000;
  return row.break_minutes * 60000;
};

const next_phase = (row: StudySessionRow, phase: StudyPhase, cycle: number): { phase: StudyPhase; cycle: number; durationMs: number } => {
  if (phase === 'focus') {
    const nextCycle = cycle + 1;
    if (nextCycle >= row.rounds) return { phase: 'long_break', cycle: nextCycle, durationMs: row.long_break_minutes * 60000 };
    return { phase: 'break', cycle: nextCycle, durationMs: row.break_minutes * 60000 };
  }
  if (phase === 'long_break') return { phase: 'focus', cycle: 0, durationMs: row.focus_minutes * 60000 };
  return { phase: 'focus', cycle, durationMs: row.focus_minutes * 60000 };
};

const advance_timer = (db: DatabaseSync, row: StudySessionRow, now: number): StudySessionRow => {
  if (row.state !== 'running' || row.phase_ends_at === null) return row;
  let phase = row.phase;
  let cycle = row.cycle;
  let endsAt = Number(row.phase_ends_at);
  let startedAt = row.phase_started_at === null ? endsAt - phase_duration_ms(row, phase) : Number(row.phase_started_at);
  let changed = false;
  let guard = 0;
  while (row.state === 'running' && endsAt <= now && guard++ < 500) {
    const next = next_phase(row, phase, cycle);
    phase = next.phase;
    cycle = next.cycle;
    startedAt = endsAt;
    endsAt = endsAt + next.durationMs;
    changed = true;
  }
  if (!changed) return row;
  db.prepare(
    'update study_sessions set phase = ?, cycle = ?, phase_started_at = ?, phase_ends_at = ?, updated_at = ? where id = ?'
  ).run(phase, cycle, startedAt, endsAt, now, row.id);
  return db.prepare('select * from study_sessions where id = ?').get(row.id) as StudySessionRow;
};

const remaining_ms = (row: StudySessionRow, now: number): number => {
  if (row.state === 'ended') return 0;
  if (row.state === 'paused') return Math.max(0, Number(row.paused_remaining_ms ?? 0));
  if (row.state === 'idle') return phase_duration_ms(row, 'focus');
  if (row.phase_ends_at === null) return 0;
  return Math.max(0, Number(row.phase_ends_at) - now);
};

const map_summary = (db: DatabaseSync, row: StudySessionRow, now: number): StudySessionSummary => {
  const participantCount = Number((db.prepare('select count(*) as n from study_participants where session_id = ?').get(row.id) as { n?: number })?.n ?? 0);
  return {
    id: row.id,
    ownerId: row.owner_id,
    groupId: row.group_id ?? null,
    title: row.title,
    goal: row.goal ?? '',
    focusMinutes: Number(row.focus_minutes),
    breakMinutes: Number(row.break_minutes),
    longBreakMinutes: Number(row.long_break_minutes),
    rounds: Number(row.rounds),
    state: row.state,
    phase: row.phase,
    cycle: Number(row.cycle),
    moderationState: row.moderation_state,
    remainingMs: remaining_ms(row, now),
    phaseEndsAt: row.state === 'running' ? row.phase_ends_at : null,
    participantCount,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
};

const load_participants = (db: DatabaseSync, sessionId: string, ownerId: string): StudyParticipant[] => {
  const rows = db.prepare(
    `select p.*, u.display_name as current_name from study_participants p
     left join users u on u.id = p.user_id where p.session_id = ? order by p.joined_at asc`
  ).all(sessionId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: String(row.user_id),
    displayName: String(row.current_name ?? row.display_name ?? 'Member'),
    joinedAt: Number(row.joined_at),
    focusSeconds: Number(row.focus_seconds ?? 0),
    goal: String(row.goal ?? ''),
    progressNote: String(row.progress_note ?? ''),
    checkinAt: row.checkin_at === null || row.checkin_at === undefined ? null : Number(row.checkin_at),
    completed: Number(row.completed) === 1,
    isOwner: String(row.user_id) === ownerId,
  }));
};

const load_checkins = (db: DatabaseSync, sessionId: string): StudyCheckin[] => {
  const rows = db.prepare(
    `select c.*, coalesce(u.display_name, 'Member') as display_name from study_checkins c
     left join users u on u.id = c.user_id where c.session_id = ? order by c.id desc limit 60`
  ).all(sessionId) as Record<string, unknown>[];
  return rows.reverse().map(row => ({
    id: Number(row.id),
    userId: String(row.user_id),
    displayName: String(row.display_name ?? 'Member'),
    goal: String(row.goal ?? ''),
    note: String(row.note ?? ''),
    focusSeconds: Number(row.focus_seconds ?? 0),
    completed: Number(row.completed) === 1,
    createdAt: Number(row.created_at),
  }));
};

const can_control_session = (db: DatabaseSync, user: PublicUser, row: StudySessionRow): boolean => {
  if (row.owner_id === user.id) return true;
  if (is_platform_moderator(user)) return false;
  if (row.group_id) {
    const role = group_role(db, row.group_id, user.id);
    return role === 'owner' || role === 'moderator';
  }
  return false;
};

const can_view_session = (db: DatabaseSync, user: PublicUser, row: StudySessionRow): boolean => {
  if (row.owner_id === user.id) return true;
  if (is_platform_moderator(user)) return true;
  if (row.group_id) {
    if (group_role(db, row.group_id, user.id)) return true;
  } else if (db.prepare('select 1 from study_participants where session_id = ? and user_id = ?').get(row.id, user.id)) {
    return true;
  }
  return false;
};

const load_for_view = (db: DatabaseSync, user: PublicUser, sessionId: string, now: number): StudySessionRow => {
  if (!is_uuid(sessionId)) throw not_found('Study session');
  let row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
  if (!row) throw not_found('Study session');
  if (!can_view_session(db, user, row)) throw forbidden('You do not have access to this study session.');
  if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Study session');
  row = advance_timer(db, row, now);
  return row;
};

const detail_from_db = (db: DatabaseSync, row: StudySessionRow, user: PublicUser, now: number): StudySessionDetail => {
  const joined = !!db.prepare('select 1 from study_participants where session_id = ? and user_id = ?').get(row.id, user.id);
  const canControl = can_control_session(db, user, row);
  const myRole: StudySessionDetail['myRole'] = row.owner_id === user.id
    ? 'owner'
    : canControl
      ? 'controller'
      : joined
        ? 'participant'
        : 'viewer';
  return {
    ...map_summary(db, row, now),
    phaseStartedAt: row.phase_started_at,
    pausedRemainingMs: row.paused_remaining_ms,
    myRole,
    canControl,
    joined,
    participants: load_participants(db, row.id, row.owner_id),
    checkins: load_checkins(db, row.id),
    serverNow: now,
  };
};

export const create_study_session = (userInput: PublicUser, rawInput: unknown, now = Date.now()): StudySessionDetail => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 120 });
  const goal = read_string(input, 'goal', { optional: true, multiline: true, max: 600, default: '' });
  const focusMinutes = read_int(input, 'focusMinutes', { min: 1, max: 180, optional: true, default: 25 });
  const breakMinutes = read_int(input, 'breakMinutes', { min: 1, max: 60, optional: true, default: 5 });
  const longBreakMinutes = read_int(input, 'longBreakMinutes', { min: 1, max: 120, optional: true, default: 15 });
  const rounds = read_int(input, 'rounds', { min: 1, max: 12, optional: true, default: 4 });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  assert_content_approved([title, goal], ['title', 'goal']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'study_session_create', user.id, 30, 10 * 60 * 1000, now);
    if (groupId) {
      if (!is_uuid(groupId)) throw not_found('Study group');
      require_group_editor(db, user, groupId, now);
    }
    const id = new_id();
    db.prepare(
      `insert into study_sessions (id, owner_id, group_id, title, goal, focus_minutes, break_minutes, long_break_minutes, rounds, state, phase, cycle, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'idle', 'focus', 0, 'approved', ?, ?)`
    ).run(id, user.id, groupId || null, title, goal, focusMinutes, breakMinutes, longBreakMinutes, rounds, now, now);
    db.prepare(
      `insert into study_participants (session_id, user_id, display_name, joined_at, goal) values (?, ?, ?, ?, ?)`
    ).run(id, user.id, user.displayName, now, goal);
    record_audit(db, user.id, 'study_session.created', 'study_session', id, { groupId: groupId || null }, now);
    const row = db.prepare('select * from study_sessions where id = ?').get(id) as StudySessionRow;
    return detail_from_db(db, row, user, now);
  }));
};

export const list_study_sessions = (userInput: PublicUser, query: { groupId?: string | null } = {}): StudySessionSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select s.* from study_sessions s
       where (
         s.owner_id = ?
         or (s.group_id is not null and s.group_id in (select group_id from group_members where user_id = ?))
         or exists (select 1 from study_participants p where p.session_id = s.id and p.user_id = ?)
         or ? = 1
       )
       and (? is null or s.group_id = ?)
       order by s.updated_at desc limit 200`
    ).all(user.id, user.id, user.id, modFlag, query.groupId ?? null, query.groupId ?? null) as StudySessionRow[];
    const out: StudySessionSummary[] = [];
    for (const raw of rows) {
      const row = advance_timer(db, raw, Date.now());
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) continue;
      out.push(map_summary(db, row, Date.now()));
    }
    return out;
  });
};

export const get_study_session = (userInput: PublicUser, sessionId: string, now = Date.now()): StudySessionDetail => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_for_view(db, user, sessionId, now);
    return detail_from_db(db, row, user, now);
  }));
};

export const join_study_session = (userInput: PublicUser, sessionId: string, now = Date.now()): StudySessionDetail => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(sessionId)) throw not_found('Study session');
    let row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
    if (!row) throw not_found('Study session');
    if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Study session');
    if (row.group_id) {
      if (!group_role(db, row.group_id, user.id) && !is_platform_moderator(user)) throw forbidden('You must be a member of this study group.');
    }
    row = advance_timer(db, row, now);
    const existing = db.prepare('select 1 from study_participants where session_id = ? and user_id = ?').get(row.id, user.id);
    if (!existing) {
      db.prepare('insert into study_participants (session_id, user_id, display_name, joined_at) values (?, ?, ?, ?)').run(row.id, user.id, user.displayName, now);
    }
    return detail_from_db(db, row, user, now);
  }));
};

export const leave_study_session = (userInput: PublicUser, sessionId: string, now = Date.now()): { joined: false; sessionId: string } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(sessionId)) throw not_found('Study session');
    const row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
    if (!row) throw not_found('Study session');
    db.prepare('delete from study_participants where session_id = ? and user_id = ?').run(row.id, user.id);
    return { joined: false as const, sessionId: row.id };
  }));
};

export type ControlAction = 'start' | 'pause' | 'resume' | 'skip' | 'end' | 'reset';

export const control_study_session = (userInput: PublicUser, sessionId: string, rawInput: unknown, now = Date.now()): StudySessionDetail => {
  const input = object_input(rawInput);
  const action = read_string(input, 'action', { max: 20 }) as ControlAction;
  if (!['start', 'pause', 'resume', 'skip', 'end', 'reset'].includes(action)) throw bad_request('invalid control action');
  const goal = read_optional_string(input, 'goal', { multiline: true, max: 600 });
  const focusMinutes = input.focusMinutes === undefined ? undefined : read_int(input, 'focusMinutes', { min: 1, max: 180 });
  const breakMinutes = input.breakMinutes === undefined ? undefined : read_int(input, 'breakMinutes', { min: 1, max: 60 });
  const longBreakMinutes = input.longBreakMinutes === undefined ? undefined : read_int(input, 'longBreakMinutes', { min: 1, max: 120 });
  const rounds = input.rounds === undefined ? undefined : read_int(input, 'rounds', { min: 1, max: 12 });
  const updatesText = [goal, input.title].filter((value): value is string => typeof value === 'string');
  if (updatesText.length) assert_content_approved(updatesText);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(sessionId)) throw not_found('Study session');
    let row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
    if (!row) throw not_found('Study session');
    if (!can_control_session(db, user, row)) throw forbidden('Only the session owner or group moderators can control the timer.');
    if (row.moderation_state === 'removed') throw forbidden('This session was removed by moderation.');
    row = advance_timer(db, row, now);

    const settingsChanged = focusMinutes !== undefined || breakMinutes !== undefined || longBreakMinutes !== undefined || rounds !== undefined;
    if (settingsChanged && !['idle', 'ended'].includes(row.state)) throw conflict('Timer settings can only change while idle or ended.');

    let state = row.state;
    let phase = row.phase;
    let cycle = row.cycle;
    let phaseStartedAt = row.phase_started_at;
    let phaseEndsAt = row.phase_ends_at;
    let pausedRemaining: number | null = row.paused_remaining_ms;

    if (action === 'start') {
      if (row.state === 'running' || row.state === 'paused') throw conflict('Session has already started.');
      state = 'running';
      phase = 'focus';
      cycle = 0;
      phaseStartedAt = now;
      phaseEndsAt = now + row.focus_minutes * 60000;
      pausedRemaining = null;
    } else if (action === 'pause') {
      if (row.state !== 'running') throw conflict('Session is not running.');
      const remaining = Math.max(0, Number(row.phase_ends_at ?? now) - now);
      state = 'paused';
      pausedRemaining = remaining;
      phaseEndsAt = null;
    } else if (action === 'resume') {
      if (row.state !== 'paused') throw conflict('Session is not paused.');
      state = 'running';
      phaseStartedAt = now;
      phaseEndsAt = now + Math.max(1, Number(row.paused_remaining_ms ?? 0));
      pausedRemaining = null;
    } else if (action === 'skip') {
      if (row.state !== 'running' && row.state !== 'paused') throw conflict('Session is not active.');
      const next = next_phase(row, row.phase, row.cycle);
      state = 'running';
      phase = next.phase;
      cycle = next.cycle;
      phaseStartedAt = now;
      phaseEndsAt = now + next.durationMs;
      pausedRemaining = null;
    } else if (action === 'end') {
      state = 'ended';
      phaseEndsAt = null;
      pausedRemaining = null;
    } else if (action === 'reset') {
      state = 'idle';
      phase = 'focus';
      cycle = 0;
      phaseStartedAt = null;
      phaseEndsAt = null;
      pausedRemaining = null;
    }

    db.prepare(
      `update study_sessions set state = ?, phase = ?, cycle = ?, phase_started_at = ?, phase_ends_at = ?, paused_remaining_ms = ?,
         focus_minutes = ?, break_minutes = ?, long_break_minutes = ?, rounds = ?, goal = ?, updated_at = ? where id = ?`
    ).run(
      state,
      phase,
      cycle,
      phaseStartedAt,
      phaseEndsAt,
      pausedRemaining,
      focusMinutes ?? row.focus_minutes,
      breakMinutes ?? row.break_minutes,
      longBreakMinutes ?? row.long_break_minutes,
      rounds ?? row.rounds,
      goal ?? row.goal,
      now,
      row.id
    );
    record_audit(db, user.id, `study_session.${action}`, 'study_session', row.id, {}, now);
    const updated = db.prepare('select * from study_sessions where id = ?').get(row.id) as StudySessionRow;
    return detail_from_db(db, updated, user, now);
  }));
};

export type CheckinResult = {
  checkin: StudyCheckin;
  session: StudySessionDetail;
};

export const checkin_study_session = (userInput: PublicUser, sessionId: string, rawInput: unknown, now = Date.now()): CheckinResult => {
  const input = object_input(rawInput);
  const note = read_string(input, 'note', { optional: true, multiline: true, max: 800, default: '' });
  const goal = read_optional_string(input, 'goal', { multiline: true, max: 600 });
  const focusSeconds = input.focusSeconds === undefined ? undefined : read_int(input, 'focusSeconds', { min: 0, max: 86400 });
  const completed = read_bool(input, 'completed', false);
  assert_content_approved([note, goal ?? ''], ['note', 'goal']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(sessionId)) throw not_found('Study session');
    let row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
    if (!row) throw not_found('Study session');
    if (row.moderation_state === 'removed') throw not_found('Study session');
    const participant = db.prepare('select * from study_participants where session_id = ? and user_id = ?').get(row.id, user.id) as Record<string, unknown> | undefined;
    if (!participant) throw forbidden('Join this study session before checking in.');
    row = advance_timer(db, row, now);
    const nextGoal = goal ?? String(participant.goal ?? '');
    const nextFocus = focusSeconds === undefined ? Number(participant.focus_seconds ?? 0) : Math.max(Number(participant.focus_seconds ?? 0), focusSeconds);
    const nextCompleted = completed || Number(participant.completed ?? 0) === 1;
    db.prepare(
      `update study_participants set goal = ?, progress_note = ?, focus_seconds = ?, completed = ?, checkin_at = ?, display_name = ?
       where session_id = ? and user_id = ?`
    ).run(nextGoal, note, nextFocus, nextCompleted ? 1 : 0, now, user.displayName, row.id, user.id);
    const inserted = db.prepare(
      `insert into study_checkins (session_id, user_id, goal, note, focus_seconds, completed, created_at) values (?, ?, ?, ?, ?, ?, ?)`
    ).run(row.id, user.id, nextGoal, note, nextFocus, nextCompleted ? 1 : 0, now);
    db.prepare('update study_sessions set updated_at = ? where id = ?').run(now, row.id);
    const checkin: StudyCheckin = {
      id: Number(inserted.lastInsertRowid),
      userId: user.id,
      displayName: user.displayName,
      goal: nextGoal,
      note,
      focusSeconds: nextFocus,
      completed: nextCompleted,
      createdAt: now,
    };
    return { checkin, session: detail_from_db(db, row, user, now) };
  }));
};

export const delete_study_session = (userInput: PublicUser, sessionId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(sessionId)) throw not_found('Study session');
    const row = db.prepare('select * from study_sessions where id = ?').get(sessionId) as StudySessionRow | undefined;
    if (!row) throw not_found('Study session');
    if (!can_control_session(db, user, row)) throw forbidden('Only the session owner or group moderators can delete this session.');
    db.prepare('delete from study_sessions where id = ?').run(row.id);
    record_audit(db, user.id, 'study_session.deleted', 'study_session', row.id, {}, now);
    return { deleted: true as const };
  }));
};
