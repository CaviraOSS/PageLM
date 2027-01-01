import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, parse_json, with_db, with_tx } from './db.ts';
import {
  classroom_role,
  is_platform_moderator,
  require_active,
  require_classroom_membership,
  require_classroom_owner,
  require_classroom_teacher,
  type ClassroomRole,
  type ClassroomRow,
} from './acl.ts';
import { assert_content_approved, can_view_moderated, record_audit } from './moderation.ts';
import { redeem_invite } from './invites.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import { find_user_by_username_in_db, get_user_with_db, type PublicUser } from './auth.ts';
import {
  is_object,
  is_uuid,
  object_input,
  read_bool,
  read_enum,
  read_int,
  read_number,
  read_optional_int,
  read_optional_string,
  read_string,
  sanitize_inline,
  sanitize_multiline,
} from './validate.ts';

export const STRUGGLING_THRESHOLD = 60;
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_CODE_LENGTH = 8;

type ClassroomMemberRow = {
  classroom_id: string;
  user_id: string;
  role: ClassroomRole;
  joined_at: number;
};

type AssignmentRow = {
  id: string;
  classroom_id: string;
  teacher_id: string;
  title: string;
  instructions: string;
  concept: string;
  resource_kind: string;
  resource_id: string | null;
  due_at: number | null;
  rubric_json: string;
  status: 'draft' | 'published' | 'archived';
  moderation_state: string;
  peer_review_anonymous: number;
  created_at: number;
  updated_at: number;
  published_at: number | null;
};

type SubmissionRow = {
  id: string;
  assignment_id: string;
  student_id: string;
  content: string;
  attachment_url: string | null;
  submitted_at: number;
  updated_at: number;
  status: 'submitted' | 'in_review' | 'graded';
  moderation_state: string;
  score: number | null;
  feedback: string | null;
  teacher_override: number | null;
  teacher_override_feedback: string | null;
  overridden_by: string | null;
  overridden_at: number | null;
};

type PeerReviewRow = {
  id: string;
  assignment_id: string;
  submission_id: string;
  reviewer_id: string;
  anonymous: number;
  status: 'assigned' | 'submitted';
  scores_json: string | null;
  comments: string | null;
  computed_score: number | null;
  submitted_at: number | null;
  created_at: number;
};

export type RubricCriterion = {
  id: string;
  label: string;
  description: string;
  maxPoints: number;
};

export type ClassroomMember = {
  userId: string;
  username: string;
  displayName: string;
  role: ClassroomRole;
  joinedAt: number;
};

export type ClassroomSummary = {
  id: string;
  ownerId: string;
  name: string;
  subject: string;
  description: string;
  joinCode: string;
  moderationState: string;
  role: ClassroomRole;
  isTeacher: boolean;
  memberCount: number;
  studentCount: number;
  assignmentCount: number;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
};

export type ClassroomDetail = ClassroomSummary & {
  members: ClassroomMember[];
  canManage: boolean;
};

export type Assignment = {
  id: string;
  classroomId: string;
  teacherId: string;
  title: string;
  instructions: string;
  concept: string;
  resourceKind: string;
  resourceId: string | null;
  dueAt: number | null;
  rubric: RubricCriterion[];
  status: 'draft' | 'published' | 'archived';
  moderationState: string;
  peerReviewAnonymous: boolean;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
};

export type Submission = {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName?: string;
  studentUsername?: string;
  content: string;
  attachmentUrl: string | null;
  submittedAt: number;
  updatedAt: number;
  status: 'submitted' | 'in_review' | 'graded';
  moderationState: string;
  score: number | null;
  feedback: string | null;
  teacherOverride: number | null;
  teacherOverrideFeedback: string | null;
  effectiveScore: number | null;
  peerReviewAverage: number | null;
  peerReviewCount: number;
  overriddenBy: string | null;
  overriddenAt: number | null;
};

export type PeerReviewScore = {
  criterionId: string;
  label: string;
  score: number;
  maxPoints: number;
  comment?: string;
};

export type PeerReviewView = {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  classroomId: string;
  classroomName: string;
  submissionId: string;
  status: 'assigned' | 'submitted';
  anonymous: boolean;
  rubric: RubricCriterion[];
  submission: {
    content: string;
    attachmentUrl: string | null;
    author: { id: string; displayName: string } | null;
  };
  reviewer: { id: string; displayName: string } | null;
  scores: PeerReviewScore[];
  comments: string;
  computedScore: number | null;
  submittedAt: number | null;
  createdAt: number;
  dueAt: number | null;
};

const generate_join_code = (db: DatabaseSync): string => {
  for (let attempt = 0; attempt < 25; attempt++) {
    const bytes = randomBytes(JOIN_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < JOIN_CODE_LENGTH; i++) code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
    if (!db.prepare('select 1 from classrooms where join_code = ?').get(code)) return code;
  }
  throw new Error('unable to allocate classroom join code');
};

const map_rubric = (row: AssignmentRow): RubricCriterion[] => {
  const parsed = parse_json<unknown>(row.rubric_json, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(is_object)
    .map(item => ({
      id: String(item.id ?? ''),
      label: String(item.label ?? ''),
      description: String(item.description ?? ''),
      maxPoints: Number(item.maxPoints ?? 1),
    }))
    .filter(item => item.id && item.label);
};

const parse_rubric = (raw: unknown): RubricCriterion[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw bad_request('rubric must be a list');
  if (raw.length > 12) throw bad_request('rubric can have at most 12 criteria');
  const criteria: RubricCriterion[] = [];
  const ids = new Set<string>();
  raw.forEach((item, index) => {
    if (!is_object(item)) throw bad_request(`rubric criterion ${index + 1} is invalid`);
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `c${index + 1}`;
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(id)) throw bad_request(`invalid rubric criterion id on row ${index + 1}`);
    if (ids.has(id)) throw bad_request('rubric criterion ids must be unique');
    ids.add(id);
    const label = read_string(item, 'label', { min: 1, max: 120 });
    const description = read_string(item, 'description', { optional: true, multiline: true, max: 500, default: '' });
    const maxPoints = read_int(item, 'maxPoints', { min: 1, max: 100 });
    criteria.push({ id, label, description, maxPoints });
  });
  if (criteria.length) {
    assert_content_approved(criteria.flatMap(item => [item.label, item.description]), criteria.flatMap(() => ['rubric', 'description']));
  }
  return criteria;
};

const map_assignment = (row: AssignmentRow): Assignment => ({
  id: row.id,
  classroomId: row.classroom_id,
  teacherId: row.teacher_id,
  title: row.title,
  instructions: row.instructions ?? '',
  concept: row.concept ?? '',
  resourceKind: row.resource_kind,
  resourceId: row.resource_id ?? null,
  dueAt: row.due_at === null || row.due_at === undefined ? null : Number(row.due_at),
  rubric: map_rubric(row),
  status: row.status,
  moderationState: row.moderation_state,
  peerReviewAnonymous: Number(row.peer_review_anonymous) === 1,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
  publishedAt: row.published_at === null || row.published_at === undefined ? null : Number(row.published_at),
});

const peer_stats = (db: DatabaseSync, submissionId: string): { average: number | null; count: number } => {
  const row = db.prepare(
    "select count(*) as n, avg(computed_score) as avg from peer_reviews where submission_id = ? and status = 'submitted'"
  ).get(submissionId) as { n?: number; avg?: number | null } | undefined;
  const count = Number(row?.n ?? 0);
  const average = count > 0 && row?.avg !== null && row?.avg !== undefined ? Math.round(Number(row.avg) * 100) / 100 : null;
  return { average, count };
};

const effective_score = (row: SubmissionRow, peerAvg: number | null): number | null => {
  if (row.teacher_override !== null && row.teacher_override !== undefined) return Number(row.teacher_override);
  if (row.score !== null && row.score !== undefined) return Number(row.score);
  return peerAvg;
};

const map_submission = (db: DatabaseSync, row: SubmissionRow, includeStudent = false): Submission => {
  const peers = peer_stats(db, row.id);
  const result: Submission = {
    id: row.id,
    assignmentId: row.assignment_id,
    studentId: row.student_id,
    content: row.content ?? '',
    attachmentUrl: row.attachment_url ?? null,
    submittedAt: Number(row.submitted_at),
    updatedAt: Number(row.updated_at),
    status: row.status,
    moderationState: row.moderation_state,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    feedback: row.feedback ?? null,
    teacherOverride: row.teacher_override === null || row.teacher_override === undefined ? null : Number(row.teacher_override),
    teacherOverrideFeedback: row.teacher_override_feedback ?? null,
    effectiveScore: effective_score(row, peers.average),
    peerReviewAverage: peers.average,
    peerReviewCount: peers.count,
    overriddenBy: row.overridden_by ?? null,
    overriddenAt: row.overridden_at === null || row.overridden_at === undefined ? null : Number(row.overridden_at),
  };
  if (includeStudent) {
    const student = db.prepare('select username, display_name from users where id = ?').get(row.student_id) as { username?: string; display_name?: string } | undefined;
    result.studentName = student?.display_name || 'Student';
    result.studentUsername = student?.username || '';
  }
  return result;
};

const map_classroom_summary = (db: DatabaseSync, row: ClassroomRow, user: PublicUser): ClassroomSummary => {
  const role = classroom_role(db, row.id, user.id) ?? (is_platform_moderator(user) ? 'teacher' : 'viewer');
  const memberCount = Number((db.prepare('select count(*) as n from classroom_members where classroom_id = ?').get(row.id) as { n?: number })?.n ?? 0);
  const studentCount = Number((db.prepare("select count(*) as n from classroom_members where classroom_id = ? and role = 'viewer'").get(row.id) as { n?: number })?.n ?? 0);
  const assignmentCount = Number((db.prepare("select count(*) as n from assignments where classroom_id = ? and status = 'published'").get(row.id) as { n?: number })?.n ?? 0);
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    subject: row.subject,
    description: row.description,
    joinCode: row.join_code,
    moderationState: row.moderation_state,
    role,
    isTeacher: role === 'owner' || role === 'teacher',
    memberCount,
    studentCount,
    assignmentCount,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    archivedAt: row.archived_at === null || row.archived_at === undefined ? null : Number(row.archived_at),
  };
};

const load_members = (db: DatabaseSync, classroomId: string): ClassroomMember[] => {
  const rows = db.prepare(
    `select cm.*, u.username, u.display_name from classroom_members cm
     join users u on u.id = cm.user_id where cm.classroom_id = ?
     order by case cm.role when 'owner' then 0 when 'teacher' then 1 else 2 end, cm.joined_at asc`
  ).all(classroomId) as Record<string, unknown>[];
  return rows.map(row => ({
    userId: String(row.user_id),
    username: String(row.username ?? ''),
    displayName: String(row.display_name ?? ''),
    role: (row.role === 'owner' || row.role === 'teacher' ? row.role : 'viewer') as ClassroomRole,
    joinedAt: Number(row.joined_at),
  }));
};

const classroom_detail_in_db = (db: DatabaseSync, row: ClassroomRow, user: PublicUser): ClassroomDetail => {
  const summary = map_classroom_summary(db, row, user);
  return {
    ...summary,
    members: load_members(db, row.id),
    canManage: summary.isTeacher && (classroom_role(db, row.id, user.id) === 'owner' || classroom_role(db, row.id, user.id) === 'teacher'),
  };
};

const load_classroom_row = (db: DatabaseSync, classroomId: string): ClassroomRow => {
  if (!is_uuid(classroomId)) throw not_found('Classroom');
  const row = db.prepare('select * from classrooms where id = ?').get(classroomId) as ClassroomRow | undefined;
  if (!row) throw not_found('Classroom');
  return row;
};

export const create_classroom = (userInput: PublicUser, rawInput: unknown, now = Date.now()): ClassroomDetail => {
  const input = object_input(rawInput);
  const name = read_string(input, 'name', { min: 2, max: 100 });
  const subject = read_string(input, 'subject', { optional: true, max: 80, default: 'General' });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 1500, default: '' });
  assert_content_approved([name, subject, description], ['name', 'subject', 'description']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'classroom_create', user.id, 20, 10 * 60 * 1000, now);
    const id = new_id();
    const joinCode = generate_join_code(db);
    db.prepare(
      `insert into classrooms (id, owner_id, name, subject, description, join_code, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 'approved', ?, ?)`
    ).run(id, user.id, name, subject, description, joinCode, now, now);
    db.prepare("insert into classroom_members (classroom_id, user_id, role, joined_at) values (?, ?, 'owner', ?)").run(id, user.id, now);
    record_audit(db, user.id, 'classroom.created', 'classroom', id, { name }, now);
    const row = db.prepare('select * from classrooms where id = ?').get(id) as ClassroomRow;
    return classroom_detail_in_db(db, row, user);
  }));
};

export const list_classrooms = (userInput: PublicUser): ClassroomSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select c.* from classrooms c
       where c.id in (select classroom_id from classroom_members where user_id = ?) or ? = 1
       order by c.updated_at desc limit 200`
    ).all(user.id, modFlag) as ClassroomRow[];
    const out: ClassroomSummary[] = [];
    for (const row of rows) {
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) continue;
      out.push(map_classroom_summary(db, row, user));
    }
    return out;
  });
};

export const get_classroom = (userInput: PublicUser, classroomId: string, now = Date.now()): ClassroomDetail => {
  return with_db(db => {
    const user = require_active(userInput, now);
    if (!is_uuid(classroomId)) throw not_found('Classroom');
    const row = load_classroom_row(db, classroomId);
    require_classroom_membership(db, user, classroomId, now);
    if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Classroom');
    return classroom_detail_in_db(db, row, user);
  });
};

export const update_classroom = (userInput: PublicUser, classroomId: string, rawInput: unknown, now = Date.now()): ClassroomDetail => {
  const input = object_input(rawInput);
  const name = read_optional_string(input, 'name', { min: 2, max: 100 });
  const subject = read_optional_string(input, 'subject', { max: 80 });
  const description = read_optional_string(input, 'description', { multiline: true, max: 1500 });
  const rotateJoinCode = read_bool(input, 'rotateJoinCode', false);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const { classroom } = require_classroom_teacher(db, user, classroomId, now);
    const nextName = name ?? classroom.name;
    const nextSubject = subject ?? classroom.subject;
    const nextDescription = description ?? classroom.description;
    assert_content_approved([nextName, nextSubject, nextDescription], ['name', 'subject', 'description']);
    const nextCode = rotateJoinCode ? generate_join_code(db) : classroom.join_code;
    db.prepare('update classrooms set name = ?, subject = ?, description = ?, join_code = ?, updated_at = ? where id = ?').run(
      nextName,
      nextSubject,
      nextDescription,
      nextCode,
      now,
      classroom.id
    );
    record_audit(db, user.id, 'classroom.updated', 'classroom', classroom.id, { rotateJoinCode }, now);
    const updated = db.prepare('select * from classrooms where id = ?').get(classroom.id) as ClassroomRow;
    return classroom_detail_in_db(db, updated, user);
  }));
};

export const delete_classroom = (userInput: PublicUser, classroomId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(classroomId)) throw not_found('Classroom');
    const row = require_classroom_owner(db, user, classroomId, now);
    db.prepare('delete from classrooms where id = ?').run(row.id);
    record_audit(db, user.id, 'classroom.deleted', 'classroom', row.id, { name: row.name }, now);
    return { deleted: true as const };
  }));
};

export const add_classroom_member = (
  userInput: PublicUser,
  classroomId: string,
  rawInput: unknown,
  now = Date.now()
): ClassroomMember => {
  const input = object_input(rawInput);
  const username = read_string(input, 'username', { max: 64 });
  const role = read_enum(input, 'role', ['viewer', 'teacher'] as const, { optional: true, default: 'viewer' });
  return with_db(db => with_tx(db, () => {
    const actor = require_active(userInput, now);
    const { classroom, role: actorRole } = require_classroom_teacher(db, actor, classroomId, now);
    if (classroom.archived_at) throw conflict('Classroom is archived.');
    if (role === 'teacher' && actorRole !== 'owner') throw forbidden('Only the classroom owner can add teachers.');
    const target = find_user_by_username_in_db(db, username);
    if (!target) throw not_found('User');
    if (target.id === classroom.owner_id) throw conflict('The classroom owner is already a member.');
    const existing = db.prepare('select role from classroom_members where classroom_id = ? and user_id = ?').get(classroom.id, target.id) as { role?: string } | undefined;
    if (existing) {
      if (existing.role === 'owner') throw conflict('Cannot change the classroom owner role.');
      if (existing.role === 'teacher' && actorRole !== 'owner') throw forbidden('Only the classroom owner can change a teacher role.');
      db.prepare('update classroom_members set role = ? where classroom_id = ? and user_id = ?').run(role, classroom.id, target.id);
      record_audit(db, actor.id, 'classroom.member_updated', 'classroom', classroom.id, { userId: target.id, role }, now);
    } else {
      db.prepare('insert into classroom_members (classroom_id, user_id, role, joined_at) values (?, ?, ?, ?)').run(classroom.id, target.id, role, now);
      record_audit(db, actor.id, 'classroom.member_added', 'classroom', classroom.id, { userId: target.id, role }, now);
    }
    return { userId: target.id, username: target.username, displayName: target.displayName, role, joinedAt: now };
  }));
};

export const update_classroom_member = (
  userInput: PublicUser,
  classroomId: string,
  memberUserId: string,
  rawInput: unknown,
  now = Date.now()
): ClassroomMember => {
  const input = object_input(rawInput);
  const role = read_enum(input, 'role', ['viewer', 'teacher'] as const);
  return with_db(db => with_tx(db, () => {
    const actor = require_active(userInput, now);
    const classroom = load_classroom_row(db, classroomId);
    require_classroom_teacher(db, actor, classroom.id, now);
    if (classroom.owner_id === memberUserId) throw bad_request('Cannot change the classroom owner role.');
    const existing = db.prepare('select * from classroom_members where classroom_id = ? and user_id = ?').get(classroom.id, memberUserId) as ClassroomMemberRow | undefined;
    if (!existing) throw not_found('Classroom member');
    const actorRole = classroom_role(db, classroom.id, actor.id);
    if ((existing.role === 'teacher' || role === 'teacher') && actorRole !== 'owner') throw forbidden('Only the classroom owner can change teacher roles.');
    db.prepare('update classroom_members set role = ? where classroom_id = ? and user_id = ?').run(role, classroom.id, memberUserId);
    record_audit(db, actor.id, 'classroom.member_updated', 'classroom', classroom.id, { userId: memberUserId, role }, now);
    const target = get_user_with_db(db, memberUserId);
    return { userId: memberUserId, username: target?.username ?? '', displayName: target?.displayName ?? 'Member', role, joinedAt: Number(existing.joined_at) };
  }));
};

export const remove_classroom_member = (
  userInput: PublicUser,
  classroomId: string,
  memberUserId: string,
  now = Date.now()
): { removed: true; left: boolean } => {
  return with_db(db => with_tx(db, () => {
    const actor = require_active(userInput, now);
    const classroom = load_classroom_row(db, classroomId);
    if (classroom.owner_id === memberUserId) throw bad_request('The classroom owner cannot be removed.');
    const existing = db.prepare('select * from classroom_members where classroom_id = ? and user_id = ?').get(classroom.id, memberUserId) as ClassroomMemberRow | undefined;
    if (!existing) throw not_found('Classroom member');
    const leaving = actor.id === memberUserId;
    if (!leaving) {
      const { role: actorRole } = require_classroom_teacher(db, actor, classroom.id, now);
      if (existing.role === 'teacher' && actorRole !== 'owner') throw forbidden('Only the classroom owner can remove teachers.');
    }
    db.prepare('delete from classroom_members where classroom_id = ? and user_id = ?').run(classroom.id, memberUserId);
    record_audit(db, actor.id, leaving ? 'classroom.member_left' : 'classroom.member_removed', 'classroom', classroom.id, { userId: memberUserId }, now);
    return { removed: true as const, left: leaving };
  }));
};

export const join_classroom = (
  userInput: PublicUser,
  rawInput: unknown,
  now = Date.now()
): { classroom: ClassroomDetail; joined: boolean; via: 'invite' | 'join_code' } => {
  const input = typeof rawInput === 'string' ? { code: rawInput } : object_input(rawInput);
  const code = read_string(input, 'code', { max: 32 }).toUpperCase();
  return with_db(db => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'classroom_join', user.id, 40, 10 * 60 * 1000, now);
    const inviteRow = db.prepare('select 1 from invite_codes where code = ? and kind = ?').get(code, 'classroom');
    if (inviteRow) {
      const redemption = redeem_invite(user, { code }, now);
      const row = load_classroom_row(db, redemption.targetId);
      return { classroom: classroom_detail_in_db(db, row, user), joined: !redemption.alreadyMember, via: 'invite' as const };
    }
    return with_tx(db, () => {
      const row = db.prepare('select * from classrooms where join_code = ?').get(code) as ClassroomRow | undefined;
      if (!row || row.moderation_state === 'removed') throw not_found('Classroom');
      if (row.archived_at) throw conflict('Classroom is archived.');
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) throw not_found('Classroom');
      const existing = classroom_role(db, row.id, user.id);
      if (!existing) {
        db.prepare("insert into classroom_members (classroom_id, user_id, role, joined_at) values (?, ?, 'viewer', ?)").run(row.id, user.id, now);
        record_audit(db, user.id, 'classroom.joined', 'classroom', row.id, { via: 'join_code' }, now);
      }
      return { classroom: classroom_detail_in_db(db, row, user), joined: !existing, via: 'join_code' as const };
    });
  });
};

const load_assignment_row = (db: DatabaseSync, assignmentId: string): AssignmentRow => {
  if (!is_uuid(assignmentId)) throw not_found('Assignment');
  const row = db.prepare('select * from assignments where id = ?').get(assignmentId) as AssignmentRow | undefined;
  if (!row) throw not_found('Assignment');
  return row;
};

const assignment_with_access = (
  db: DatabaseSync,
  user: PublicUser,
  assignmentId: string,
  now: number
): { assignment: AssignmentRow; isTeacher: boolean; role: ClassroomRole; classroom: ClassroomRow } => {
  const assignment = load_assignment_row(db, assignmentId);
  const classroom = load_classroom_row(db, assignment.classroom_id);
  const membership = require_classroom_membership(db, user, assignment.classroom_id, now);
  const isPlatform = is_platform_moderator(user) && membership.role === 'teacher' && !classroom_role(db, classroom.id, user.id);
  if (!membership.isTeacher && assignment.status !== 'published') throw not_found('Assignment');
  if (assignment.moderation_state !== 'approved' && !membership.isTeacher && !isPlatform) throw not_found('Assignment');
  return { assignment, isTeacher: membership.isTeacher, role: membership.role, classroom };
};

export const create_assignment = (userInput: PublicUser, classroomId: string, rawInput: unknown, now = Date.now()): Assignment => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 160 });
  const instructions = read_string(input, 'instructions', { optional: true, multiline: true, max: 4000, default: '' });
  const concept = read_string(input, 'concept', { optional: true, max: 80, default: '' });
  const resourceKind = read_enum(input, 'resourceKind', ['text', 'quiz', 'deck', 'notebook', 'link', 'template'] as const, { optional: true, default: 'text' });
  const resourceId = read_optional_string(input, 'resourceId', { max: 120 });
  const dueAt = input.dueAt === undefined || input.dueAt === null ? null : read_number(input, 'dueAt', { min: 0, max: 9e15 });
  const rubric = parse_rubric(input.rubric);
  const peerReviewAnonymous = read_bool(input, 'peerReviewAnonymous', true);
  assert_content_approved([title, instructions, concept], ['title', 'instructions', 'concept']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'assignment_create', user.id, 60, 10 * 60 * 1000, now);
    require_classroom_teacher(db, user, classroomId, now);
    const id = new_id();
    db.prepare(
      `insert into assignments (id, classroom_id, teacher_id, title, instructions, concept, resource_kind, resource_id, due_at, rubric_json, status, moderation_state, peer_review_anonymous, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'approved', ?, ?, ?)`
    ).run(id, classroomId, user.id, title, instructions, concept, resourceKind, resourceId || null, dueAt, JSON.stringify(rubric), peerReviewAnonymous ? 1 : 0, now, now);
    record_audit(db, user.id, 'assignment.created', 'assignment', id, { classroomId }, now);
    const row = load_assignment_row(db, id);
    return map_assignment(row);
  }));
};

export const update_assignment = (userInput: PublicUser, assignmentId: string, rawInput: unknown, now = Date.now()): Assignment => {
  const input = object_input(rawInput);
  const title = read_optional_string(input, 'title', { min: 1, max: 160 });
  const instructions = read_optional_string(input, 'instructions', { multiline: true, max: 4000 });
  const concept = read_optional_string(input, 'concept', { max: 80 });
  const dueAt = input.dueAt === undefined ? undefined : input.dueAt === null ? null : read_number(input, 'dueAt', { min: 0, max: 9e15 });
  const rubric = input.rubric === undefined ? undefined : parse_rubric(input.rubric);
  const peerReviewAnonymous = input.peerReviewAnonymous === undefined ? undefined : read_bool(input, 'peerReviewAnonymous', true);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(assignmentId)) throw not_found('Assignment');
    const row = load_assignment_row(db, assignmentId);
    require_classroom_teacher(db, user, row.classroom_id, now);
    if (row.status === 'archived') throw conflict('Archived assignments cannot be edited.');
    const nextTitle = title ?? row.title;
    const nextInstructions = instructions ?? row.instructions;
    const nextConcept = concept ?? row.concept;
    assert_content_approved([nextTitle, nextInstructions, nextConcept], ['title', 'instructions', 'concept']);
    db.prepare(
      `update assignments set title = ?, instructions = ?, concept = ?, due_at = ?, rubric_json = ?, peer_review_anonymous = ?, updated_at = ? where id = ?`
    ).run(
      nextTitle,
      nextInstructions,
      nextConcept,
      dueAt === undefined ? row.due_at : dueAt,
      rubric === undefined ? row.rubric_json : JSON.stringify(rubric),
      peerReviewAnonymous === undefined ? row.peer_review_anonymous : peerReviewAnonymous ? 1 : 0,
      now,
      row.id
    );
    record_audit(db, user.id, 'assignment.updated', 'assignment', row.id, {}, now);
    return map_assignment(load_assignment_row(db, row.id));
  }));
};

export const publish_assignment = (userInput: PublicUser, assignmentId: string, now = Date.now()): Assignment => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(assignmentId)) throw not_found('Assignment');
    const row = load_assignment_row(db, assignmentId);
    require_classroom_teacher(db, user, row.classroom_id, now);
    if (row.status === 'archived') throw conflict('Archived assignments cannot be published.');
    if (row.status === 'published') return map_assignment(row);
    const rubric = map_rubric(row);
    assert_content_approved([row.title, row.instructions, row.concept, ...rubric.flatMap(item => [item.label, item.description])], ['assignment']);
    if (row.moderation_state === 'removed') throw forbidden('This assignment was removed by moderation.');
    db.prepare("update assignments set status = 'published', published_at = ?, updated_at = ? where id = ?").run(now, now, row.id);
    record_audit(db, user.id, 'assignment.published', 'assignment', row.id, {}, now);
    return map_assignment(load_assignment_row(db, row.id));
  }));
};

export const delete_assignment = (userInput: PublicUser, assignmentId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(assignmentId)) throw not_found('Assignment');
    const row = load_assignment_row(db, assignmentId);
    require_classroom_teacher(db, user, row.classroom_id, now);
    db.prepare('delete from assignments where id = ?').run(row.id);
    record_audit(db, user.id, 'assignment.deleted', 'assignment', row.id, {}, now);
    return { deleted: true as const };
  }));
};

export type AssignmentWithMine = Assignment & {
  classroomName: string;
  submissionCount: number;
  peerReviewAssigned: number;
  peerReviewSubmitted: number;
  mySubmission: Submission | null;
};

export const list_assignments = (userInput: PublicUser, classroomId: string, now = Date.now()): AssignmentWithMine[] => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const membership = require_classroom_membership(db, user, classroomId, now);
    const rows = db.prepare(
      `select * from assignments where classroom_id = ? and status != 'archived'
       ${membership.isTeacher ? '' : "and status = 'published'"}
       order by coalesce(published_at, created_at) desc limit 200`
    ).all(classroomId) as AssignmentRow[];
    const out: AssignmentWithMine[] = [];
    for (const row of rows) {
      if (row.moderation_state !== 'approved' && !membership.isTeacher) continue;
      const submissionCount = Number((db.prepare("select count(*) as n from submissions where assignment_id = ? and moderation_state = 'approved'").get(row.id) as { n?: number })?.n ?? 0);
      const peerAssigned = Number((db.prepare('select count(*) as n from peer_reviews where assignment_id = ?').get(row.id) as { n?: number })?.n ?? 0);
      const peerSubmitted = Number((db.prepare("select count(*) as n from peer_reviews where assignment_id = ? and status = 'submitted'").get(row.id) as { n?: number })?.n ?? 0);
      const mineRow = db.prepare('select * from submissions where assignment_id = ? and student_id = ?').get(row.id, user.id) as SubmissionRow | undefined;
      out.push({
        ...map_assignment(row),
        classroomName: membership.classroom.name,
        submissionCount,
        peerReviewAssigned: peerAssigned,
        peerReviewSubmitted: peerSubmitted,
        mySubmission: mineRow ? map_submission(db, mineRow) : null,
      });
    }
    return out;
  });
};

export const get_assignment = (userInput: PublicUser, assignmentId: string, now = Date.now()): AssignmentWithMine => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const { assignment, classroom } = assignment_with_access(db, user, assignmentId, now);
    const submissionCount = Number((db.prepare("select count(*) as n from submissions where assignment_id = ? and moderation_state = 'approved'").get(assignment.id) as { n?: number })?.n ?? 0);
    const peerAssigned = Number((db.prepare('select count(*) as n from peer_reviews where assignment_id = ?').get(assignment.id) as { n?: number })?.n ?? 0);
    const peerSubmitted = Number((db.prepare("select count(*) as n from peer_reviews where assignment_id = ? and status = 'submitted'").get(assignment.id) as { n?: number })?.n ?? 0);
    const mineRow = db.prepare('select * from submissions where assignment_id = ? and student_id = ?').get(assignment.id, user.id) as SubmissionRow | undefined;
    return {
      ...map_assignment(assignment),
      classroomName: classroom.name,
      submissionCount,
      peerReviewAssigned: peerAssigned,
      peerReviewSubmitted: peerSubmitted,
      mySubmission: mineRow ? map_submission(db, mineRow) : null,
    };
  });
};

const normalize_attachment_url = (raw: unknown): string | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw bad_request('attachmentUrl must be text');
  const value = raw.trim().slice(0, 500);
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw bad_request('attachmentUrl must be a valid https link');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw bad_request('attachmentUrl must use http or https');
  return url.toString();
};

export const submit_assignment = (userInput: PublicUser, assignmentId: string, rawInput: unknown, now = Date.now()): Submission => {
  const input = object_input(rawInput);
  const content = read_string(input, 'content', { optional: true, multiline: true, max: 12000, default: '' });
  const attachmentUrl = normalize_attachment_url(input.attachmentUrl);
  if (!content && !attachmentUrl) throw bad_request('Submission needs written content or an attachment link.');
  assert_content_approved([content, attachmentUrl ?? ''], ['content', 'attachmentUrl']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'submission_create', user.id, 60, 10 * 60 * 1000, now);
    if (!is_uuid(assignmentId)) throw not_found('Assignment');
    const assignment = load_assignment_row(db, assignmentId);
    const membership = require_classroom_membership(db, user, assignment.classroom_id, now);
    if (membership.isTeacher) throw forbidden('Only students can submit assignments.');
    if (assignment.status !== 'published') throw not_found('Assignment');
    if (assignment.moderation_state !== 'approved') throw not_found('Assignment');
    const existing = db.prepare('select * from submissions where assignment_id = ? and student_id = ?').get(assignment.id, user.id) as SubmissionRow | undefined;
    if (existing) {
      if (existing.status === 'graded') throw conflict('This submission has already been graded.');
      const submittedReview = db.prepare("select 1 from peer_reviews where submission_id = ? and status = 'submitted' limit 1").get(existing.id);
      if (submittedReview) throw conflict('Peer review has already started for this submission.');
      throw conflict('You already submitted this assignment. Edit your existing submission instead.');
    }
    const id = new_id();
    db.prepare(
      `insert into submissions (id, assignment_id, student_id, content, attachment_url, submitted_at, updated_at, status, moderation_state)
       values (?, ?, ?, ?, ?, ?, ?, 'submitted', 'approved')`
    ).run(id, assignment.id, user.id, content, attachmentUrl, now, now);
    record_audit(db, user.id, 'submission.created', 'submission', id, { assignmentId: assignment.id }, now);
    return map_submission(db, db.prepare('select * from submissions where id = ?').get(id) as SubmissionRow, true);
  }));
};

const load_submission_row = (db: DatabaseSync, submissionId: string): SubmissionRow => {
  if (!is_uuid(submissionId)) throw not_found('Submission');
  const row = db.prepare('select * from submissions where id = ?').get(submissionId) as SubmissionRow | undefined;
  if (!row) throw not_found('Submission');
  return row;
};

export const update_submission = (userInput: PublicUser, submissionId: string, rawInput: unknown, now = Date.now()): Submission => {
  const input = object_input(rawInput);
  const content = read_optional_string(input, 'content', { multiline: true, max: 12000 });
  const attachmentUrl = input.attachmentUrl === undefined ? undefined : normalize_attachment_url(input.attachmentUrl);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_submission_row(db, submissionId);
    if (row.student_id !== user.id) throw forbidden('Only the submitting student can edit this submission.');
    if (row.status === 'graded') throw conflict('Graded submissions cannot be edited.');
    const submittedReview = db.prepare("select 1 from peer_reviews where submission_id = ? and status = 'submitted' limit 1").get(row.id);
    if (submittedReview) throw conflict('Peer review has already started for this submission.');
    const nextContent = content ?? row.content;
    const nextUrl = attachmentUrl === undefined ? row.attachment_url : attachmentUrl;
    if (!nextContent && !nextUrl) throw bad_request('Submission needs written content or an attachment link.');
    assert_content_approved([nextContent, nextUrl ?? ''], ['content', 'attachmentUrl']);
    db.prepare('update submissions set content = ?, attachment_url = ?, updated_at = ? where id = ?').run(nextContent, nextUrl, now, row.id);
    return map_submission(db, load_submission_row(db, row.id), true);
  }));
};

export const list_submissions = (userInput: PublicUser, assignmentId: string, now = Date.now()): Submission[] => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const { assignment, isTeacher } = assignment_with_access(db, user, assignmentId, now);
    if (isTeacher) {
      const rows = db.prepare('select * from submissions where assignment_id = ? order by submitted_at asc').all(assignment.id) as SubmissionRow[];
      return rows.map(row => map_submission(db, row, true));
    }
    const row = db.prepare('select * from submissions where assignment_id = ? and student_id = ?').get(assignment.id, user.id) as SubmissionRow | undefined;
    return row && row.moderation_state !== 'removed' ? [map_submission(db, row)] : [];
  });
};

export const get_submission = (userInput: PublicUser, submissionId: string, now = Date.now()): Submission => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const row = load_submission_row(db, submissionId);
    const assignment = load_assignment_row(db, row.assignment_id);
    const membership = require_classroom_membership(db, user, assignment.classroom_id, now);
    const isAuthor = row.student_id === user.id;
    if (!membership.isTeacher && !isAuthor) throw forbidden('You do not have access to this submission.');
    if (row.moderation_state !== 'approved' && !isAuthor && !membership.isTeacher && !can_view_moderated(row.moderation_state, user, row.student_id)) throw not_found('Submission');
    return map_submission(db, row, membership.isTeacher);
  });
};

export const grade_submission = (
  userInput: PublicUser,
  submissionId: string,
  rawInput: unknown,
  now = Date.now()
): Submission => {
  const input = object_input(rawInput);
  const score = read_number(input, 'score', { min: 0, max: 100 });
  const feedback = read_optional_string(input, 'feedback', { multiline: true, max: 4000 });
  const override = read_bool(input, 'override', false);
  if (feedback !== undefined) assert_content_approved([feedback], ['feedback']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_submission_row(db, submissionId);
    const assignment = load_assignment_row(db, row.assignment_id);
    require_classroom_teacher(db, user, assignment.classroom_id, now);
    if (override) {
      db.prepare(
        `update submissions set teacher_override = ?, teacher_override_feedback = ?, overridden_by = ?, overridden_at = ?, status = 'graded', updated_at = ? where id = ?`
      ).run(score, feedback ?? row.teacher_override_feedback ?? row.feedback ?? null, user.id, now, now, row.id);
      record_audit(db, user.id, 'submission.overridden', 'submission', row.id, { score }, now);
    } else {
      db.prepare(
        `update submissions set score = ?, feedback = ?, status = 'graded', updated_at = ? where id = ?`
      ).run(score, feedback ?? row.feedback ?? null, now, row.id);
      record_audit(db, user.id, 'submission.graded', 'submission', row.id, { score }, now);
    }
    return map_submission(db, load_submission_row(db, row.id), true);
  }));
};

export const assign_peer_reviews = (
  userInput: PublicUser,
  assignmentId: string,
  rawInput: unknown = {},
  now = Date.now()
): { assignmentId: string; anonymous: boolean; reviewsPerSubmission: number; assigned: number; pending: number; submitted: number } => {
  const input = object_input(rawInput ?? {});
  const anonymous = read_bool(input, 'anonymous', true);
  const reviewsPerSubmission = read_int(input, 'reviewsPerSubmission', { min: 1, max: 5, optional: true, default: 2 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(assignmentId)) throw not_found('Assignment');
    const assignment = load_assignment_row(db, assignmentId);
    const { classroom } = require_classroom_teacher(db, user, assignment.classroom_id, now);
    if (assignment.status !== 'published') throw conflict('Publish the assignment before assigning peer reviews.');
    const rubric = map_rubric(assignment);
    if (!rubric.length) throw bad_request('Add a scoring rubric before assigning peer reviews.');
    const submissions = db.prepare("select * from submissions where assignment_id = ? and moderation_state = 'approved' order by submitted_at asc").all(assignment.id) as SubmissionRow[];
    if (!submissions.length) throw bad_request('No submissions are available for peer review.');
    const students = db.prepare("select user_id from classroom_members where classroom_id = ? and role = 'viewer' order by user_id asc").all(classroom.id) as { user_id: string }[];
    if (students.length < 2) throw bad_request('At least two students are needed for peer review.');
    db.prepare("delete from peer_reviews where assignment_id = ? and status = 'assigned'").run(assignment.id);
    const insert = db.prepare(
      `insert or ignore into peer_reviews (id, assignment_id, submission_id, reviewer_id, anonymous, status, created_at)
       values (?, ?, ?, ?, ?, 'assigned', ?)`
    );
    let assigned = 0;
    submissions.forEach((submission, index) => {
      const existingSubmitted = new Set(
        (db.prepare("select reviewer_id from peer_reviews where submission_id = ? and status = 'submitted'").all(submission.id) as { reviewer_id: string }[]).map(
          row => row.reviewer_id
        )
      );
      const existingPending = new Set(
        (db.prepare("select reviewer_id from peer_reviews where submission_id = ? and status = 'assigned'").all(submission.id) as { reviewer_id: string }[]).map(
          row => row.reviewer_id
        )
      );
      const eligible = students.map(row => row.user_id).filter(id => id !== submission.student_id);
      let added = 0;
      for (let step = 0; step < eligible.length && added < reviewsPerSubmission; step++) {
        const reviewer = eligible[(index + step) % eligible.length];
        if (existingSubmitted.has(reviewer) || existingPending.has(reviewer)) continue;
        const result = insert.run(new_id(), assignment.id, submission.id, reviewer, anonymous ? 1 : 0, now);
        if (Number(result.changes ?? 0) > 0) {
          added++;
          assigned++;
        }
      }
    });
    db.prepare("update assignments set peer_review_anonymous = ?, updated_at = ? where id = ?").run(anonymous ? 1 : 0, now, assignment.id);
    db.prepare("update submissions set status = 'in_review' where assignment_id = ? and status = 'submitted' and moderation_state = 'approved'").run(assignment.id);
    const pending = Number((db.prepare("select count(*) as n from peer_reviews where assignment_id = ? and status = 'assigned'").get(assignment.id) as { n?: number })?.n ?? 0);
    const submitted = Number((db.prepare("select count(*) as n from peer_reviews where assignment_id = ? and status = 'submitted'").get(assignment.id) as { n?: number })?.n ?? 0);
    record_audit(db, user.id, 'peer_reviews.assigned', 'assignment', assignment.id, { assigned, reviewsPerSubmission, anonymous }, now);
    return { assignmentId: assignment.id, anonymous, reviewsPerSubmission, assigned, pending, submitted };
  }));
};

const load_peer_review_row = (db: DatabaseSync, reviewId: string): PeerReviewRow => {
  if (!is_uuid(reviewId)) throw not_found('Peer review');
  const row = db.prepare('select * from peer_reviews where id = ?').get(reviewId) as PeerReviewRow | undefined;
  if (!row) throw not_found('Peer review');
  return row;
};

const peer_review_view = (
  db: DatabaseSync,
  review: PeerReviewRow,
  options: { hideReviewer: boolean; hideAuthor: boolean }
): PeerReviewView => {
  const assignment = load_assignment_row(db, review.assignment_id);
  const submission = load_submission_row(db, review.submission_id);
  const classroom = load_classroom_row(db, assignment.classroom_id);
  const student = get_user_with_db(db, submission.student_id);
  const reviewer = get_user_with_db(db, review.reviewer_id);
  const parsed = parse_json<{ criteria?: PeerReviewScore[] } | null>(review.scores_json, null);
  return {
    id: review.id,
    assignmentId: assignment.id,
    assignmentTitle: assignment.title,
    classroomId: classroom.id,
    classroomName: classroom.name,
    submissionId: submission.id,
    status: review.status,
    anonymous: Number(review.anonymous) === 1,
    rubric: map_rubric(assignment),
    submission: {
      content: submission.content,
      attachmentUrl: submission.attachment_url,
      author: options.hideAuthor || !student ? null : { id: student.id, displayName: student.displayName },
    },
    reviewer: options.hideReviewer || !reviewer ? null : { id: reviewer.id, displayName: reviewer.displayName },
    scores: Array.isArray(parsed?.criteria) ? parsed!.criteria! : [],
    comments: review.comments ?? '',
    computedScore: review.computed_score === null || review.computed_score === undefined ? null : Number(review.computed_score),
    submittedAt: review.submitted_at === null || review.submitted_at === undefined ? null : Number(review.submitted_at),
    createdAt: Number(review.created_at),
    dueAt: assignment.due_at === null ? null : Number(assignment.due_at),
  };
};

const review_visible = (db: DatabaseSync, review: PeerReviewRow): boolean => {
  const assignment = load_assignment_row(db, review.assignment_id);
  if (assignment.moderation_state === 'removed') return false;
  const submission = load_submission_row(db, review.submission_id);
  if (submission.moderation_state === 'removed') return false;
  return true;
};

export const list_my_peer_reviews = (userInput: PublicUser, now = Date.now()): PeerReviewView[] => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const rows = db.prepare('select * from peer_reviews where reviewer_id = ? order by created_at desc limit 200').all(user.id) as PeerReviewRow[];
    const out: PeerReviewView[] = [];
    for (const review of rows) {
      if (!review_visible(db, review)) continue;
      const hiddenAuthor = Number(review.anonymous) === 1;
      out.push(peer_review_view(db, review, { hideReviewer: false, hideAuthor: hiddenAuthor }));
    }
    return out;
  });
};

export const get_peer_review = (userInput: PublicUser, reviewId: string, now = Date.now()): PeerReviewView => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const review = load_peer_review_row(db, reviewId);
    if (review.reviewer_id !== user.id) throw forbidden('This peer review is not assigned to you.');
    if (!review_visible(db, review)) throw not_found('Peer review');
    return peer_review_view(db, review, { hideReviewer: false, hideAuthor: Number(review.anonymous) === 1 });
  });
};

export const submit_peer_review = (
  userInput: PublicUser,
  reviewId: string,
  rawInput: unknown,
  now = Date.now()
): PeerReviewView => {
  const input = object_input(rawInput);
  const comments = read_string(input, 'comments', { optional: true, multiline: true, max: 3000, default: '' });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const review = load_peer_review_row(db, reviewId);
    if (review.reviewer_id !== user.id) throw forbidden('This peer review is not assigned to you.');
    if (review.status === 'submitted') throw conflict('This peer review has already been submitted.');
    const assignment = load_assignment_row(db, review.assignment_id);
    if (assignment.status !== 'published') throw conflict('The assignment is not published.');
    if (assignment.moderation_state !== 'approved') throw not_found('Peer review');
    const submission = load_submission_row(db, review.submission_id);
    if (submission.student_id === user.id) throw forbidden('You cannot review your own submission.');
    if (submission.moderation_state !== 'approved') throw not_found('Submission');
    const rubric = map_rubric(assignment);
    if (!rubric.length) throw bad_request('Assignment has no scoring rubric.');
    const rawScores = input.scores;
    const scoreMap = new Map<string, { score: number; comment?: string }>();
    if (Array.isArray(rawScores)) {
      for (const item of rawScores) {
        if (!is_object(item)) throw bad_request('invalid score entry');
        const criterionId = read_string(item, 'criterionId', { max: 40 });
        const score = read_number(item, 'score', { min: 0, max: 100 });
        const comment = read_optional_string(item, 'comment', { multiline: true, max: 500 });
        scoreMap.set(criterionId, { score, ...(comment ? { comment } : {}) });
      }
    } else if (is_object(rawScores)) {
      for (const [criterionId, value] of Object.entries(rawScores)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw bad_request('score must be a number');
        scoreMap.set(criterionId, { score: value });
      }
    } else {
      throw bad_request('scores are required');
    }
    const criteria: PeerReviewScore[] = [];
    let total = 0;
    let maxPoints = 0;
    const moderationTexts: string[] = [comments];
    for (const criterion of rubric) {
      const submittedScore = scoreMap.get(criterion.id);
      if (!submittedScore) throw bad_request(`Missing score for rubric criterion: ${criterion.label}`);
      if (!Number.isFinite(submittedScore.score) || submittedScore.score < 0 || submittedScore.score > criterion.maxPoints) {
        throw bad_request(`Score for ${criterion.label} must be between 0 and ${criterion.maxPoints}`);
      }
      total += submittedScore.score;
      maxPoints += criterion.maxPoints;
      if (submittedScore.comment) moderationTexts.push(submittedScore.comment);
      criteria.push({
        criterionId: criterion.id,
        label: criterion.label,
        score: submittedScore.score,
        maxPoints: criterion.maxPoints,
        ...(submittedScore.comment ? { comment: submittedScore.comment } : {}),
      });
    }
    for (const key of scoreMap.keys()) {
      if (!rubric.some(criterion => criterion.id === key)) throw bad_request('Unknown rubric criterion in scores.');
    }
    assert_content_approved(moderationTexts, moderationTexts.map((_, index) => (index === 0 ? 'comments' : 'criterion comment')));
    const computedScore = maxPoints > 0 ? Math.round((total / maxPoints) * 10000) / 100 : 0;
    const scoresJson = JSON.stringify({ criteria, total, maxPoints, percentage: computedScore });
    db.prepare(
      "update peer_reviews set status = 'submitted', scores_json = ?, comments = ?, computed_score = ?, submitted_at = ? where id = ?"
    ).run(scoresJson, comments, computedScore, now, review.id);
    if (submission.status === 'submitted') {
      db.prepare("update submissions set status = 'in_review', updated_at = ? where id = ?").run(now, submission.id);
    }
    record_audit(db, user.id, 'peer_review.submitted', 'submission', submission.id, { reviewId: review.id, computedScore }, now);
    return peer_review_view(db, load_peer_review_row(db, review.id), { hideReviewer: false, hideAuthor: Number(review.anonymous) === 1 });
  }));
};

export type SubmissionPeerReviewSummary = {
  submissionId: string;
  averageScore: number | null;
  count: number;
  reviews: PeerReviewView[];
};

export const list_submission_peer_reviews = (userInput: PublicUser, submissionId: string, now = Date.now()): SubmissionPeerReviewSummary => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const submission = load_submission_row(db, submissionId);
    const assignment = load_assignment_row(db, submission.assignment_id);
    const membership = require_classroom_membership(db, user, assignment.classroom_id, now);
    const isAuthor = submission.student_id === user.id;
    const isTeacher = membership.isTeacher;
    if (!isTeacher && !isAuthor) throw forbidden('You do not have access to these peer reviews.');
    if (submission.moderation_state === 'removed') throw not_found('Submission');
    const rows = db.prepare('select * from peer_reviews where submission_id = ? order by created_at asc').all(submission.id) as PeerReviewRow[];
    const visibleRows = isTeacher ? rows : rows.filter(row => row.status === 'submitted');
    const reviews = visibleRows.map(row => {
      const anonymous = Number(row.anonymous) === 1;
      return peer_review_view(db, row, {
        hideReviewer: !isTeacher && anonymous,
        hideAuthor: isAuthor ? !isTeacher && false : false,
      });
    });
    const submitted = rows.filter(row => row.status === 'submitted' && row.computed_score !== null);
    const averageScore = submitted.length ? Math.round((submitted.reduce((sum, row) => sum + Number(row.computed_score), 0) / submitted.length) * 100) / 100 : null;
    return { submissionId: submission.id, averageScore, count: submitted.length, reviews };
  });
};

type ConceptStat = { concept: string; attempts: number; averageScore: number };

export type ClassroomAnalytics = {
  classroom: { id: string; name: string; subject: string; joinCode: string };
  generatedAt: number;
  strugglingThreshold: number;
  students: {
    userId: string;
    username: string;
    displayName: string;
    submittedCount: number;
    gradedCount: number;
    completionRate: number;
    averageScore: number | null;
    concepts: ConceptStat[];
    strugglingConcepts: string[];
  }[];
  cohort: {
    assignmentsCount: number;
    totalStudents: number;
    totalPossibleSubmissions: number;
    totalSubmissions: number;
    completionRate: number;
    averageScore: number | null;
    concepts: { concept: string; attempts: number; studentsAttempted: number; averageScore: number; mastery: number; struggling: boolean; studentsStruggling: number }[];
  };
  alerts: {
    type: 'student_struggling' | 'cohort_struggling';
    severity: 'high' | 'medium';
    concept: string;
    mastery: number;
    studentId?: string;
    studentName?: string;
    studentsStruggling?: number;
    message: string;
  }[];
  assignments: {
    id: string;
    title: string;
    concept: string;
    status: string;
    dueAt: number | null;
    publishedAt: number | null;
    submissionCount: number;
    gradedCount: number;
    averageScore: number | null;
  }[];
};

const round2 = (value: number) => Math.round(value * 100) / 100;

export const classroom_analytics = (userInput: PublicUser, classroomId: string, now = Date.now()): ClassroomAnalytics => {
  return with_db(db => {
    const user = require_active(userInput, now);
    if (!is_uuid(classroomId)) throw not_found('Classroom');
    const { classroom } = require_classroom_teacher(db, user, classroomId, now);
    const members = load_members(db, classroom.id);
    const students = members.filter(member => member.role === 'viewer');
    const assignmentRows = db.prepare("select * from assignments where classroom_id = ? and status = 'published' order by coalesce(published_at, created_at) asc").all(classroom.id) as AssignmentRow[];
    const submissionRows = db.prepare(
      `select s.* from submissions s join assignments a on a.id = s.assignment_id
       where a.classroom_id = ? and a.status = 'published' and s.moderation_state = 'approved'`
    ).all(classroom.id) as SubmissionRow[];
    const peerSubmitted = db.prepare(
      `select p.submission_id, avg(p.computed_score) as avg, count(*) as n from peer_reviews p
       where p.status = 'submitted' group by p.submission_id`
    ).all() as { submission_id: string; avg: number; n: number }[];
    const peerBySubmission = new Map(peerSubmitted.map(row => [row.submission_id, Number(row.avg)]));
    const assignmentById = new Map(assignmentRows.map(row => [row.id, row]));
    const concept_of = (assignment: AssignmentRow) => (assignment.concept || classroom.subject || 'General').trim() || 'General';
    const submissionsByStudent = new Map<string, SubmissionRow[]>();
    for (const submission of submissionRows) {
      const list = submissionsByStudent.get(submission.student_id) || [];
      list.push(submission);
      submissionsByStudent.set(submission.student_id, list);
    }
    const cohortConceptMap = new Map<string, { totalScore: number; attempts: number; perStudent: Map<string, { total: number; attempts: number }> }>();
    const alerts: ClassroomAnalytics['alerts'] = [];
    let allScoresSum = 0;
    let allScoresCount = 0;
    let totalSubmissions = 0;

    const studentStats = students.map(student => {
      const subs = submissionsByStudent.get(student.userId) || [];
      const approvedSubs = subs.filter(submission => {
        const assignment = assignmentById.get(submission.assignment_id);
        return !!assignment;
      });
      totalSubmissions += approvedSubs.length;
      const conceptMap = new Map<string, { total: number; attempts: number }>();
      let scoreSum = 0;
      let scoreCount = 0;
      for (const submission of approvedSubs) {
        const assignment = assignmentById.get(submission.assignment_id)!;
        const peerAvg = peerBySubmission.has(submission.id) ? peerBySubmission.get(submission.id)! : null;
        const score = effective_score(submission, peerAvg);
        if (score === null) continue;
        scoreSum += score;
        scoreCount++;
        allScoresSum += score;
        allScoresCount++;
        const concept = concept_of(assignment);
        const entry = conceptMap.get(concept) || { total: 0, attempts: 0 };
        entry.total += score;
        entry.attempts++;
        conceptMap.set(concept, entry);
        const cohortEntry = cohortConceptMap.get(concept) || { totalScore: 0, attempts: 0, perStudent: new Map() };
        cohortEntry.totalScore += score;
        cohortEntry.attempts++;
        const studentEntry = cohortEntry.perStudent.get(student.userId) || { total: 0, attempts: 0 };
        studentEntry.total += score;
        studentEntry.attempts++;
        cohortEntry.perStudent.set(student.userId, studentEntry);
        cohortConceptMap.set(concept, cohortEntry);
      }
      const concepts: ConceptStat[] = [...conceptMap.entries()].map(([concept, entry]) => ({
        concept,
        attempts: entry.attempts,
        averageScore: entry.attempts ? round2(entry.total / entry.attempts) : 0,
      }));
      const struggling = concepts.filter(item => item.averageScore < STRUGGLING_THRESHOLD).map(item => item.concept);
      for (const item of concepts) {
        if (item.averageScore < STRUGGLING_THRESHOLD) {
          alerts.push({
            type: 'student_struggling',
            severity: item.averageScore < STRUGGLING_THRESHOLD - 20 ? 'high' : 'medium',
            concept: item.concept,
            mastery: item.averageScore,
            studentId: student.userId,
            studentName: student.displayName,
            message: `${student.displayName} is struggling with ${item.concept} (${item.averageScore}% mastery)`,
          });
        }
      }
      return {
        userId: student.userId,
        username: student.username,
        displayName: student.displayName,
        submittedCount: approvedSubs.length,
        gradedCount: scoreCount,
        completionRate: assignmentRows.length ? round2((approvedSubs.length / assignmentRows.length) * 100) : 0,
        averageScore: scoreCount ? round2(scoreSum / scoreCount) : null,
        concepts,
        strugglingConcepts: struggling,
      };
    });

    const cohortConcepts = [...cohortConceptMap.entries()]
      .map(([concept, entry]) => {
        const mastery = entry.attempts ? round2(entry.totalScore / entry.attempts) : 0;
        const studentsStruggling = [...entry.perStudent.values()].filter(studentEntry => studentEntry.attempts > 0 && studentEntry.total / studentEntry.attempts < STRUGGLING_THRESHOLD).length;
        if (mastery < STRUGGLING_THRESHOLD && entry.attempts > 0) {
          alerts.push({
            type: 'cohort_struggling',
            severity: mastery < STRUGGLING_THRESHOLD - 20 ? 'high' : 'medium',
            concept,
            mastery,
            studentsStruggling,
            message: `Cohort mastery for ${concept} is ${mastery}% across ${entry.attempts} graded submission${entry.attempts === 1 ? '' : 's'}`,
          });
        }
        return {
          concept,
          attempts: entry.attempts,
          studentsAttempted: entry.perStudent.size,
          averageScore: mastery,
          mastery,
          struggling: mastery < STRUGGLING_THRESHOLD,
          studentsStruggling,
        };
      })
      .sort((a, b) => a.mastery - b.mastery);

    const assignmentSummaries = assignmentRows.map(assignment => {
      const subs = submissionRows.filter(submission => submission.assignment_id === assignment.id);
      const scores = subs
        .map(submission => effective_score(submission, peerBySubmission.has(submission.id) ? peerBySubmission.get(submission.id)! : null))
        .filter((score): score is number => score !== null);
      return {
        id: assignment.id,
        title: assignment.title,
        concept: concept_of(assignment),
        status: assignment.status,
        dueAt: assignment.due_at === null ? null : Number(assignment.due_at),
        publishedAt: assignment.published_at === null ? null : Number(assignment.published_at),
        submissionCount: subs.length,
        gradedCount: scores.length,
        averageScore: scores.length ? round2(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
      };
    });

    alerts.sort((a, b) => (a.severity === b.severity ? b.mastery - a.mastery : a.severity === 'high' ? -1 : 1));
    const totalPossible = assignmentRows.length * students.length;
    return {
      classroom: { id: classroom.id, name: classroom.name, subject: classroom.subject, joinCode: classroom.join_code },
      generatedAt: now,
      strugglingThreshold: STRUGGLING_THRESHOLD,
      students: studentStats,
      cohort: {
        assignmentsCount: assignmentRows.length,
        totalStudents: students.length,
        totalPossibleSubmissions: totalPossible,
        totalSubmissions,
        completionRate: totalPossible ? round2((totalSubmissions / totalPossible) * 100) : 0,
        averageScore: allScoresCount ? round2(allScoresSum / allScoresCount) : null,
        concepts: cohortConcepts,
      },
      alerts,
      assignments: assignmentSummaries,
    };
  });
};

export const CLASSROOM_HELPERS = { get_user_with_db, sanitize_inline, sanitize_multiline, read_optional_int, classroom_role };
