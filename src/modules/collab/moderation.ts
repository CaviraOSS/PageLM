import type { DatabaseSync } from 'node:sqlite';
import { CollabError, bad_request, conflict, forbidden, not_found } from './errors.ts';
import { as_bool, as_int, new_id, parse_json, with_db, with_tx } from './db.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import {
  is_platform_moderator,
  require_admin,
  require_platform_moderator,
  type GroupRow,
} from './acl.ts';
import { revoke_user_sessions, to_public_user, type PublicUser } from './auth.ts';
import {
  collect_texts,
  is_object,
  object_input,
  read_optional_string,
  read_string,
  sanitize_inline,
  sanitize_multiline,
} from './validate.ts';

export type ModerationSeverity = 'low' | 'medium' | 'high';
export type ModerationDecision = 'approved' | 'flagged' | 'rejected';

export type ModerationFlag = {
  category: string;
  severity: ModerationSeverity;
  label: string;
  field?: string;
};

export type ModerationResult = {
  decision: ModerationDecision;
  flags: ModerationFlag[];
  score: number;
  checkedTexts: number;
};

type PhraseRule = { pattern: RegExp; category: string; severity: ModerationSeverity; label: string };

const escape_regex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word_rule = (words: string[], category: string, severity: ModerationSeverity, label: string): PhraseRule => ({
  pattern: new RegExp(`(?<![a-z0-9])(?:${words.map(escape_regex).join('|')})(?![a-z0-9])`, 'i'),
  category,
  severity,
  label,
});

const PHRASE_RULES: PhraseRule[] = [
  { pattern: /<\s*(?:script|iframe|object|embed|svg|style|link|meta)\b/i, category: 'unsafe_markup', severity: 'high', label: 'Unsafe embedded markup' },
  { pattern: /\bjavascript\s*:/i, category: 'unsafe_markup', severity: 'high', label: 'Unsafe script URL' },
  { pattern: /\b(?:data|vbscript)\s*:\s*text\/html/i, category: 'unsafe_markup', severity: 'high', label: 'Unsafe data URL' },
  { pattern: /\bon(?:error|load|click|mouseover|focus|submit)\s*=/i, category: 'unsafe_markup', severity: 'high', label: 'Inline event handler markup' },
  word_rule(['kill yourself', 'kys', 'hang yourself', 'go die', 'i will kill you', "i'll kill you", 'shoot up', 'bomb threat', 'bomb the school'], 'threat_self_harm', 'high', 'Threat or self-harm encouragement'),
  word_rule(['nigger', 'nigga', 'faggot', 'kike', 'spic', 'chink', 'wetback', 'tranny', 'retard', 'retarded'], 'hate_speech', 'high', 'Hate speech or slur'),
  word_rule(['fuck', 'fucking', 'fucked', 'motherfucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard', 'cunt', 'whore', 'slut', 'dickhead', 'prick'], 'profanity', 'medium', 'Profane language'),
  word_rule(['idiot', 'moron', 'loser', 'worthless', 'shut up'], 'harassment', 'medium', 'Abusive or harassing language'),
  { pattern: /\b(?:buy now|free money|click here to win|crypto giveaway|earn money fast|get rich quick|work from home|casino bonus|telegram me|dm me on telegram)\b/i, category: 'spam', severity: 'medium', label: 'Spam or solicitation phrase' },
  { pattern: /\bviagra\b/i, category: 'spam', severity: 'medium', label: 'Spam product mention' },
];

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/;
const URL_RE = /(?:https?:\/\/|www\.)[^\s]+/gi;

export const moderate_content = (texts: unknown[], options: { fields?: string[] } = {}): ModerationResult => {
  const fields = Array.isArray(texts) ? texts : [texts];
  const flags: ModerationFlag[] = [];
  let score = 0;
  let checked = 0;
  const seen = new Set<string>();
  const add = (flag: ModerationFlag, field?: string) => {
    const key = `${flag.category}:${flag.severity}:${flag.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    flags.push({ ...flag, ...(field ? { field } : {}) });
    score += flag.severity === 'high' ? 100 : flag.severity === 'medium' ? 30 : 5;
  };
  for (let index = 0; index < fields.length; index++) {
    const raw = fields[index];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    checked++;
    const field = options.fields?.[index];
    const normalized = raw.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
    for (const rule of PHRASE_RULES) {
      if (rule.pattern.test(normalized)) add({ category: rule.category, severity: rule.severity, label: rule.label }, field);
    }
    const urls = normalized.match(URL_RE) || [];
    if (urls.length > 3) add({ category: 'spam', severity: 'medium', label: 'Excessive links' }, field);
    if (EMAIL_RE.test(normalized)) add({ category: 'pii', severity: 'low', label: 'Contains an email address' }, field);
    else if (PHONE_RE.test(normalized)) add({ category: 'pii', severity: 'low', label: 'Contains a phone number' }, field);
    if (/[a-z]{40,}/i.test(normalized) || /(.)\1{14,}/.test(normalized)) add({ category: 'spam', severity: 'low', label: 'Suspicious repeated characters' }, field);
    if (normalized.length > 40 && normalized === normalized.toUpperCase() && /[A-Z]{20,}/.test(normalized)) {
      add({ category: 'shouting', severity: 'low', label: 'Excessive capitalization' }, field);
    }
  }
  const decision: ModerationDecision = flags.some(flag => flag.severity === 'high')
    ? 'rejected'
    : flags.some(flag => flag.severity === 'medium')
      ? 'flagged'
      : 'approved';
  return { decision, flags, score, checkedTexts: checked };
};

export const assert_content_approved = (texts: unknown[] | string, fields?: string[]): ModerationResult => {
  const list = Array.isArray(texts) ? texts : [texts];
  const result = moderate_content(list, fields ? { fields } : {});
  if (result.decision !== 'approved') {
    throw new CollabError('content_rejected', 'This content did not pass the community safety filter.', 422, {
      decision: result.decision,
      flags: result.flags,
    });
  }
  return result;
};

export const assert_content_not_rejected = (texts: unknown[] | string, fields?: string[]): ModerationResult => {
  const list = Array.isArray(texts) ? texts : [texts];
  const result = moderate_content(list, fields ? { fields } : {});
  if (result.decision === 'rejected') {
    throw new CollabError('content_rejected', 'This content violates the community safety policy.', 422, {
      decision: result.decision,
      flags: result.flags,
    });
  }
  return result;
};

export const record_audit = (
  db: DatabaseSync,
  actorId: string | null,
  action: string,
  targetKind: string | null,
  targetId: string | null,
  metadata?: Record<string, unknown>,
  now = Date.now()
): void => {
  db.prepare(
    'insert into audit_log (actor_id, action, target_kind, target_id, metadata_json, created_at) values (?, ?, ?, ?, ?, ?)'
  ).run(actorId, action, targetKind, targetId, metadata ? JSON.stringify(metadata) : null, now);
};

export const REPORTABLE_KINDS = [
  'group',
  'doc',
  'graph',
  'deck',
  'library_item',
  'assignment',
  'submission',
  'user',
  'study_session',
  'quiz_room',
  'voice_room',
  'classroom',
] as const;
export type ReportableKind = (typeof REPORTABLE_KINDS)[number];

export const MODERATABLE_KINDS = [
  'group',
  'doc',
  'graph',
  'deck',
  'library_item',
  'assignment',
  'submission',
  'study_session',
  'quiz_room',
  'voice_room',
  'classroom',
] as const;
export type ModeratableKind = (typeof MODERATABLE_KINDS)[number];

const TARGET_TABLES: Record<string, { table: string; column?: string }> = {
  group: { table: 'groups', column: 'moderation_state' },
  doc: { table: 'docs', column: 'moderation_state' },
  graph: { table: 'graphs', column: 'moderation_state' },
  deck: { table: 'decks', column: 'moderation_state' },
  library_item: { table: 'library_items', column: 'status' },
  assignment: { table: 'assignments', column: 'moderation_state' },
  submission: { table: 'submissions', column: 'moderation_state' },
  study_session: { table: 'study_sessions', column: 'moderation_state' },
  quiz_room: { table: 'quiz_rooms', column: 'moderation_state' },
  voice_room: { table: 'voice_rooms', column: 'moderation_state' },
  classroom: { table: 'classrooms', column: 'moderation_state' },
};

const target_exists = (db: DatabaseSync, kind: string, id: string): boolean => {
  if (kind === 'user') return !!db.prepare('select 1 from users where id = ?').get(id);
  const spec = TARGET_TABLES[kind];
  if (!spec) return false;
  return !!db.prepare(`select 1 from ${spec.table} where id = ?`).get(id);
};

export type Report = {
  id: string;
  reporterId: string;
  reporterName: string;
  targetKind: string;
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolution: string | null;
  resolvedBy: string | null;
  resolvedAt: number | null;
  createdAt: number;
};

const map_report = (row: Record<string, unknown>): Report => ({
  id: String(row.id),
  reporterId: String(row.reporter_id),
  reporterName: String(row.reporter_name ?? ''),
  targetKind: String(row.target_kind),
  targetId: String(row.target_id),
  reason: String(row.reason),
  details: String(row.details ?? ''),
  status: row.status === 'resolved' || row.status === 'dismissed' ? row.status : 'open',
  resolution: row.resolution ? String(row.resolution) : null,
  resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
  resolvedAt: row.resolved_at === null || row.resolved_at === undefined ? null : Number(row.resolved_at),
  createdAt: Number(row.created_at),
});

export const create_report = (reporter: PublicUser, rawInput: unknown, now = Date.now()): Report => {
  const input = object_input(rawInput);
  const targetKind = read_string(input, 'targetKind', { max: 40 });
  if (!(REPORTABLE_KINDS as readonly string[]).includes(targetKind)) throw bad_request('invalid targetKind');
  const targetId = read_string(input, 'targetId', { max: 120 });
  const reason = read_string(input, 'reason', { max: 120 });
  const details = read_string(input, 'details', { optional: true, multiline: true, max: 2000, default: '' });
  assert_content_not_rejected([reason, details], ['reason', 'details']);
  return with_db(db => with_tx(db, () => {
    enforce_rate_limit(db, 'report_create', reporter.id, 15, 10 * 60 * 1000, now);
    if (!target_exists(db, targetKind, targetId)) throw not_found('Reported content');
    const existing = db.prepare(
      "select r.*, u.display_name as reporter_name from reports r join users u on u.id = r.reporter_id where r.reporter_id = ? and r.target_kind = ? and r.target_id = ? and r.status = 'open'"
    ).get(reporter.id, targetKind, targetId) as Record<string, unknown> | undefined;
    if (existing) return { ...map_report(existing), duplicate: true } as Report;
    const id = new_id();
    db.prepare(
      `insert into reports (id, reporter_id, target_kind, target_id, reason, details, status, created_at)
       values (?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(id, reporter.id, targetKind, targetId, reason, details, now);
    record_audit(db, reporter.id, 'report.created', targetKind, targetId, { reason, reportId: id }, now);
    const row = db.prepare(
      'select r.*, u.display_name as reporter_name from reports r join users u on u.id = r.reporter_id where r.id = ?'
    ).get(id) as Record<string, unknown>;
    return map_report(row);
  }));
};

export const list_my_reports = (user: PublicUser): Report[] => {
  return with_db(db => {
    const rows = db.prepare(
      'select r.*, u.display_name as reporter_name from reports r join users u on u.id = r.reporter_id where r.reporter_id = ? order by r.created_at desc limit 100'
    ).all(user.id) as Record<string, unknown>[];
    return rows.map(map_report);
  });
};

export const to_moderation_state = (action: 'approve' | 'restore' | 'quarantine' | 'takedown'): 'approved' | 'quarantined' | 'removed' => {
  if (action === 'approve' || action === 'restore') return 'approved';
  if (action === 'quarantine') return 'quarantined';
  return 'removed';
};

const library_status_for_action = (action: 'approve' | 'restore' | 'quarantine' | 'takedown'): string => {
  if (action === 'approve' || action === 'restore') return 'published';
  if (action === 'quarantine') return 'quarantined';
  return 'removed';
};

export const set_target_moderation_state = (
  db: DatabaseSync,
  kind: ModeratableKind,
  id: string,
  state: 'approved' | 'quarantined' | 'removed',
  now = Date.now()
): Record<string, unknown> => {
  const spec = TARGET_TABLES[kind];
  if (!spec) throw bad_request('invalid targetKind');
  const row = db.prepare(`select * from ${spec.table} where id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row) throw not_found('Target resource');
  if (kind === 'library_item') {
    const status = library_status_for_action(state === 'approved' ? 'approve' : state === 'quarantined' ? 'quarantine' : 'takedown');
    db.prepare('update library_items set status = ?, updated_at = ? where id = ?').run(status, now, id);
    return row;
  }
  db.prepare(`update ${spec.table} set moderation_state = ?, updated_at = ? where id = ?`).run(state, now, id);
  return row;
};

export type ModerationActionInput = {
  action: string;
  targetKind?: string;
  targetId?: string;
  reportId?: string;
  userId?: string;
  role?: string;
  reason?: string;
  notes?: string;
  until?: number | null;
};

export const suspend_user = (
  db: DatabaseSync,
  actor: PublicUser,
  input: { userId: string; reason: string; until?: number | null },
  now = Date.now()
): PublicUser => {
  if (input.userId === actor.id) throw bad_request('You cannot suspend your own account');
  const row = db.prepare('select * from users where id = ?').get(input.userId) as Record<string, unknown> | undefined;
  if (!row) throw not_found('User');
  if (row.role === 'admin' && actor.role !== 'admin') throw forbidden('Only an administrator can suspend another administrator.');
  if (input.until !== undefined && input.until !== null && (!Number.isFinite(input.until) || input.until <= now)) {
    throw bad_request('Suspension expiry must be in the future');
  }
  db.prepare('update users set suspended_at = ?, suspended_until = ?, suspended_reason = ? where id = ?').run(
    now,
    input.until ?? null,
    input.reason.slice(0, 300),
    input.userId
  );
  revoke_user_sessions(db, input.userId, now);
  return to_public_user(db.prepare('select * from users where id = ?').get(input.userId) as Parameters<typeof to_public_user>[0]);
};

export const unsuspend_user = (db: DatabaseSync, userId: string): PublicUser => {
  const row = db.prepare('select * from users where id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!row) throw not_found('User');
  db.prepare('update users set suspended_at = null, suspended_until = null, suspended_reason = null where id = ?').run(userId);
  return to_public_user(db.prepare('select * from users where id = ?').get(userId) as Parameters<typeof to_public_user>[0]);
};

export const set_user_role = (db: DatabaseSync, actor: PublicUser, targetUserId: string, role: string, now = Date.now()): PublicUser => {
  if (!['user', 'moderator', 'admin'].includes(role)) throw bad_request('invalid role');
  const row = db.prepare('select * from users where id = ?').get(targetUserId) as Record<string, unknown> | undefined;
  if (!row) throw not_found('User');
  if (row.role === 'admin' && role !== 'admin') {
    const admins = Number((db.prepare("select count(*) as n from users where role = 'admin'").get() as { n?: number })?.n ?? 0);
    if (admins <= 1) throw conflict('Cannot demote the last administrator');
  }
  db.prepare('update users set role = ? where id = ?').run(role, targetUserId);
  return to_public_user(db.prepare('select * from users where id = ?').get(targetUserId) as Parameters<typeof to_public_user>[0]);
};

export type ModerationActionRecord = {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetKind: string;
  targetId: string;
  reason: string;
  notes: string;
  createdAt: number;
};

export const apply_moderation_action = (actorInput: PublicUser, rawInput: unknown, now = Date.now()): Record<string, unknown> => {
  const input = object_input(rawInput);
  const action = read_string(input, 'action', { max: 40 });
  const notes = read_string(input, 'notes', { optional: true, multiline: true, max: 2000, default: '' });
  const reason = read_string(input, 'reason', { optional: true, max: 300, default: '' });
  return with_db(db => with_tx(db, () => {
    const actor = require_platform_moderator(actorInput, now);
    let targetKind = '';
    let targetId = '';
    let detail = '';

    if (action === 'dismiss_report' || action === 'resolve_report') {
      const reportId = read_string(input, 'reportId', { max: 120 });
      const report = db.prepare('select * from reports where id = ?').get(reportId) as Record<string, unknown> | undefined;
      if (!report) throw not_found('Report');
      if (report.status !== 'open') throw conflict('Report is already closed');
      const status = action === 'dismiss_report' ? 'dismissed' : 'resolved';
      db.prepare('update reports set status = ?, resolution = ?, resolved_by = ?, resolved_at = ? where id = ?').run(status, notes || action, actor.id, now, reportId);
      targetKind = String(report.target_kind);
      targetId = String(report.target_id);
      detail = `report ${status}`;
    } else if (action === 'suspend_user' || action === 'unsuspend_user') {
      const userId = read_string(input, 'userId', { max: 120 });
      if (action === 'suspend_user') {
        if (!reason) throw bad_request('A suspension reason is required');
        const until = input.until === undefined || input.until === null ? null : Number(input.until);
        suspend_user(db, actor, { userId, reason, until }, now);
        targetKind = 'user';
        targetId = userId;
        detail = 'suspended';
        const openReports = db.prepare("select id from reports where target_kind = 'user' and target_id = ? and status = 'open'").all(userId) as { id: string }[];
        for (const report of openReports) {
          db.prepare("update reports set status = 'resolved', resolution = 'user_suspended', resolved_by = ?, resolved_at = ? where id = ?").run(actor.id, now, report.id);
        }
      } else {
        unsuspend_user(db, userId);
        targetKind = 'user';
        targetId = userId;
        detail = 'unsuspended';
      }
    } else if (action === 'set_user_role') {
      require_admin(actor, now);
      const userId = read_string(input, 'userId', { max: 120 });
      const role = read_string(input, 'role', { max: 20 });
      set_user_role(db, actor, userId, role, now);
      targetKind = 'user';
      targetId = userId;
      detail = `role:${role}`;
    } else if (action === 'approve' || action === 'restore' || action === 'quarantine' || action === 'takedown') {
      targetKind = read_string(input, 'targetKind', { max: 40 });
      targetId = read_string(input, 'targetId', { max: 120 });
      if (!(MODERATABLE_KINDS as readonly string[]).includes(targetKind)) throw bad_request('invalid targetKind');
      if (action === 'takedown' && !reason && !notes) throw bad_request('A reason is required for takedown');
      const state = to_moderation_state(action);
      if (targetKind === 'user') {
        if (action === 'takedown' || action === 'quarantine') {
          suspend_user(db, actor, { userId: targetId, reason: reason || notes || 'Policy violation' }, now);
        }
      } else {
        const previous = set_target_moderation_state(db, targetKind as ModeratableKind, targetId, state, now);
        if (targetKind === 'library_item') {
          db.prepare('update library_items set moderated_by = ?, moderated_at = ?, moderation_notes = ? where id = ?').run(
            actor.id,
            now,
            notes || reason || null,
            targetId
          );
        }
        void previous;
      }
      const openReports = db.prepare('select id from reports where target_kind = ? and target_id = ? and status = ?').all(targetKind, targetId, 'open') as { id: string }[];
      for (const report of openReports) {
        db.prepare('update reports set status = ?, resolution = ?, resolved_by = ?, resolved_at = ? where id = ?').run(
          'resolved',
          `moderation:${action}`,
          actor.id,
          now,
          report.id
        );
      }
      detail = action;
    } else {
      throw bad_request('Unsupported moderation action');
    }

    const actionId = new_id();
    db.prepare(
      'insert into moderation_actions (id, actor_id, action, target_kind, target_id, reason, notes, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(actionId, actor.id, action, targetKind, targetId, reason, notes, now);
    record_audit(db, actor.id, `moderation.${action}`, targetKind || null, targetId || null, { reason, notes, detail }, now);
    return {
      ok: true,
      action: { id: actionId, actorId: actor.id, action, targetKind, targetId, reason, notes, createdAt: now, detail },
    };
  }));
};

export const list_moderation_queue = (actorInput: PublicUser): Record<string, unknown> => {
  return with_db(db => {
    const actor = require_platform_moderator(actorInput);
    const reports = db.prepare(
      `select r.*, u.display_name as reporter_name from reports r
       left join users u on u.id = r.reporter_id
       where r.status = 'open' order by r.created_at desc limit 200`
    ).all() as Record<string, unknown>[];
    const pendingLibrary = db.prepare(
      `select l.*, u.display_name as author_name from library_items l
       left join users u on u.id = l.author_id
       where l.status in ('pending_review', 'quarantined') order by l.created_at desc limit 100`
    ).all() as Record<string, unknown>[];
    const quarantined = db.prepare(
      `select 'group' as kind, id, name as title, moderation_state, updated_at from groups where moderation_state in ('quarantined','removed')
       union all select 'doc', id, title, moderation_state, updated_at from docs where moderation_state in ('quarantined','removed')
       union all select 'graph', id, title, moderation_state, updated_at from graphs where moderation_state in ('quarantined','removed')
       union all select 'deck', id, title, moderation_state, updated_at from decks where moderation_state in ('quarantined','removed')
       union all select 'assignment', id, title, moderation_state, updated_at from assignments where moderation_state in ('quarantined','removed')
       union all select 'submission', id, assignment_id, moderation_state, updated_at from submissions where moderation_state in ('quarantined','removed')
       union all select 'study_session', id, title, moderation_state, updated_at from study_sessions where moderation_state in ('quarantined','removed')
       union all select 'quiz_room', id, title, moderation_state, updated_at from quiz_rooms where moderation_state in ('quarantined','removed')
       union all select 'voice_room', id, title, moderation_state, updated_at from voice_rooms where moderation_state in ('quarantined','removed')
       order by updated_at desc limit 100`
    ).all() as Record<string, unknown>[];
    const recentActions = db.prepare(
      `select m.*, u.display_name as actor_name from moderation_actions m
       left join users u on u.id = m.actor_id order by m.created_at desc limit 50`
    ).all() as Record<string, unknown>[];
    return {
      reports: reports.map(row => map_report(row)),
      pendingLibrary: pendingLibrary.map(row => ({
        id: String(row.id),
        authorId: String(row.author_id),
        authorName: String(row.author_name ?? ''),
        kind: String(row.kind),
        title: String(row.title),
        description: String(row.description ?? ''),
        subject: String(row.subject ?? ''),
        status: String(row.status),
        createdAt: Number(row.created_at),
      })),
      quarantined: quarantined.map(row => ({
        kind: String(row.kind),
        id: String(row.id),
        title: String(row.title ?? ''),
        state: String(row.moderation_state),
        updatedAt: Number(row.updated_at),
      })),
      recentActions: recentActions.map(row => ({
        id: String(row.id),
        actorId: String(row.actor_id),
        actorName: String(row.actor_name ?? ''),
        action: String(row.action),
        targetKind: String(row.target_kind),
        targetId: String(row.target_id),
        reason: String(row.reason ?? ''),
        notes: String(row.notes ?? ''),
        createdAt: Number(row.created_at),
      })),
      counts: { openReports: reports.length, pendingLibrary: pendingLibrary.length, quarantined: quarantined.length },
    };
  });
};

export type AuditEntry = {
  id: number;
  actorId: string | null;
  actorName: string;
  action: string;
  targetKind: string | null;
  targetId: string | null;
  metadata: unknown;
  createdAt: number;
};

export const list_audit_log = (actorInput: PublicUser, query: { limit?: number; before?: number } = {}): AuditEntry[] => {
  return with_db(db => {
    require_platform_moderator(actorInput);
    const limit = Math.min(200, Math.max(1, Math.trunc(Number(query.limit) || 100)));
    const rows = db.prepare(
      `select a.*, coalesce(u.display_name, 'system') as actor_name from audit_log a
       left join users u on u.id = a.actor_id
       where (? is null or a.id < ?) order by a.id desc limit ?`
    ).all(query.before ?? null, query.before ?? null, limit) as Record<string, unknown>[];
    return rows.map(row => ({
      id: Number(row.id),
      actorId: row.actor_id ? String(row.actor_id) : null,
      actorName: String(row.actor_name ?? 'system'),
      action: String(row.action),
      targetKind: row.target_kind ? String(row.target_kind) : null,
      targetId: row.target_id ? String(row.target_id) : null,
      metadata: row.metadata_json ? parse_json(row.metadata_json, null) : null,
      createdAt: Number(row.created_at),
    }));
  });
};

export const sanitize_report_input = (input: unknown) => object_input(input);

export const moderate_payload_texts = (payload: unknown, extra: string[] = []): ModerationResult => {
  const texts = [...extra, ...collect_texts(payload)];
  return moderate_content(texts);
};

export const normalize_moderation_state = (value: unknown): string => {
  const state = String(value ?? 'approved');
  return ['approved', 'quarantined', 'removed'].includes(state) ? state : 'removed';
};

export const is_hidden_by_moderation = (state: unknown, isOwner: boolean, isModerator: boolean): boolean => {
  if (state === 'approved') return false;
  if (isModerator) return false;
  if (isOwner) return false;
  return true;
};

export const can_view_moderated = (state: unknown, actor: PublicUser | null | undefined, ownerId: string | null | undefined): boolean => {
  if (state === 'approved') return true;
  if (!actor) return false;
  if (is_platform_moderator(actor)) return true;
  return !!ownerId && ownerId === actor.id;
};

export const group_moderation_state_approved = (group: Pick<GroupRow, 'moderation_state'>): boolean => group.moderation_state === 'approved';

export const clamp_int = as_int;
export const flag_value = as_bool;
export const sanitize_note = sanitize_multiline;
export const clean_label = sanitize_inline;
export const validate_object = is_object;
export const optional_reason = read_optional_string;
