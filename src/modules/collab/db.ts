import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { open_db } from '../db/sqlite.ts';

export const COLLAB_SCHEMA_VERSION = 1;

const SCHEMA = `
create table if not exists collab_meta (key text primary key, value text not null);

create table if not exists users (
  id text primary key,
  username text not null unique,
  display_name text not null,
  email text,
  role text not null default 'user' check(role in ('user','moderator','admin')),
  password_hash text not null,
  created_at integer not null,
  last_login_at integer,
  suspended_at integer,
  suspended_until integer,
  suspended_reason text
);

create table if not exists user_workspaces (
  user_id text not null references users(id) on delete cascade,
  owner_key text not null unique,
  bound_at integer not null,
  primary key (user_id, owner_key)
);

create table if not exists auth_sessions (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at integer not null,
  expires_at integer not null,
  last_seen_at integer not null,
  revoked_at integer
);
create index if not exists auth_sessions_user on auth_sessions(user_id);

create table if not exists invite_codes (
  code text primary key,
  kind text not null check(kind in ('group','classroom')),
  target_id text not null,
  role text not null,
  created_by text not null references users(id),
  created_at integer not null,
  expires_at integer,
  max_uses integer not null default 1,
  uses integer not null default 0,
  revoked_at integer
);

create table if not exists groups (
  id text primary key,
  owner_id text not null references users(id),
  name text not null,
  description text not null default '',
  visibility text not null default 'private' check(visibility in ('private','invite')),
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null
);

create table if not exists group_members (
  group_id text not null references groups(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role text not null check(role in ('owner','teacher','moderator','editor','viewer')),
  joined_at integer not null,
  primary key (group_id, user_id)
);
create index if not exists group_members_user on group_members(user_id);

create table if not exists shares (
  id text primary key,
  resource_kind text not null,
  resource_id text not null,
  owner_user_id text not null references users(id),
  owner_key text,
  title text not null default '',
  grantee_type text not null check(grantee_type in ('user','group')),
  grantee_id text not null,
  permission text not null check(permission in ('viewer','editor')),
  created_at integer not null,
  revoked_at integer
);
create unique index if not exists shares_active_unique on shares(resource_kind, resource_id, grantee_type, grantee_id) where revoked_at is null;
create index if not exists shares_owner on shares(owner_user_id);
create index if not exists shares_resource on shares(resource_kind, resource_id);

create table if not exists docs (
  id text primary key,
  owner_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  title text not null,
  content text not null default '',
  revision integer not null default 1,
  moderation_state text not null default 'approved',
  last_edited_by text references users(id),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists docs_group on docs(group_id);

create table if not exists doc_revisions (
  id integer primary key autoincrement,
  doc_id text not null references docs(id) on delete cascade,
  revision integer not null,
  author_id text references users(id),
  author_name text not null default '',
  ops_json text not null,
  content text not null,
  summary text not null default '',
  created_at integer not null,
  unique(doc_id, revision)
);

create table if not exists doc_presence (
  doc_id text not null references docs(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  display_name text not null,
  cursor integer not null default 0,
  selection_end integer,
  typing integer not null default 0,
  updated_at integer not null,
  primary key (doc_id, user_id)
);

create table if not exists graphs (
  id text primary key,
  owner_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  title text not null,
  description text not null default '',
  revision integer not null default 1,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null
);
create index if not exists graphs_group on graphs(group_id);

create table if not exists graph_nodes (
  graph_id text not null references graphs(id) on delete cascade,
  node_id text not null,
  label text not null,
  description text not null default '',
  x real not null default 0,
  y real not null default 0,
  updated_at integer not null,
  updated_by text references users(id),
  updated_by_name text not null default '',
  primary key (graph_id, node_id)
);

create table if not exists graph_edges (
  graph_id text not null references graphs(id) on delete cascade,
  edge_id text not null,
  from_node text not null,
  to_node text not null,
  label text not null default '',
  updated_at integer not null,
  updated_by text references users(id),
  updated_by_name text not null default '',
  primary key (graph_id, edge_id)
);

create table if not exists graph_revisions (
  id integer primary key autoincrement,
  graph_id text not null references graphs(id) on delete cascade,
  revision integer not null,
  author_id text references users(id),
  author_name text not null default '',
  ops_json text not null,
  created_at integer not null,
  unique(graph_id, revision)
);

create table if not exists decks (
  id text primary key,
  owner_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  title text not null,
  description text not null default '',
  subject text not null default 'General',
  forked_from text,
  revision integer not null default 1,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null
);
create index if not exists decks_group on decks(group_id);

create table if not exists deck_cards (
  id text primary key,
  deck_id text not null references decks(id) on delete cascade,
  question text not null,
  answer text not null,
  tag text not null default 'General',
  created_by text references users(id),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists deck_cards_deck on deck_cards(deck_id);

create table if not exists deck_subscriptions (
  user_id text not null references users(id) on delete cascade,
  deck_id text not null references decks(id) on delete cascade,
  subscribed_at integer not null,
  primary key (user_id, deck_id)
);

create table if not exists deck_reviews (
  user_id text not null references users(id) on delete cascade,
  card_id text not null references deck_cards(id) on delete cascade,
  deck_id text not null references decks(id) on delete cascade,
  reps integer not null default 0,
  reps_total integer not null default 0,
  lapses integer not null default 0,
  state text not null default 'new',
  step integer not null default 0,
  stability real not null default 0,
  difficulty real not null default 5,
  due integer not null default 0,
  last_rated integer,
  last_rating text,
  elapsed_days real not null default 0,
  scheduled_days integer not null default 0,
  interval_days integer not null default 0,
  ease real not null default 2.5,
  primary key (user_id, card_id)
);
create index if not exists deck_reviews_deck on deck_reviews(user_id, deck_id);

create table if not exists study_sessions (
  id text primary key,
  owner_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  title text not null,
  goal text not null default '',
  focus_minutes integer not null default 25,
  break_minutes integer not null default 5,
  long_break_minutes integer not null default 15,
  rounds integer not null default 4,
  state text not null default 'idle' check(state in ('idle','running','paused','ended')),
  phase text not null default 'focus' check(phase in ('focus','break','long_break')),
  phase_started_at integer,
  phase_ends_at integer,
  paused_remaining_ms integer,
  cycle integer not null default 0,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null
);

create table if not exists study_participants (
  session_id text not null references study_sessions(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  display_name text not null,
  joined_at integer not null,
  focus_seconds integer not null default 0,
  goal text not null default '',
  progress_note text not null default '',
  checkin_at integer,
  completed integer not null default 0,
  primary key (session_id, user_id)
);

create table if not exists study_checkins (
  id integer primary key autoincrement,
  session_id text not null references study_sessions(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  goal text not null default '',
  note text not null default '',
  focus_seconds integer not null default 0,
  completed integer not null default 0,
  created_at integer not null
);
create index if not exists study_checkins_session on study_checkins(session_id, id);

create table if not exists voice_rooms (
  id text primary key,
  owner_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  session_id text references study_sessions(id) on delete set null,
  title text not null,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null
);

create table if not exists voice_participants (
  room_id text not null references voice_rooms(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  display_name text not null,
  joined_at integer not null,
  last_seen integer not null,
  muted integer not null default 0,
  muted_by text,
  primary key (room_id, user_id)
);

create table if not exists voice_kicks (
  room_id text not null references voice_rooms(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  kicked_by text not null references users(id),
  created_at integer not null,
  expires_at integer not null,
  reason text not null default '',
  primary key (room_id, user_id)
);

create table if not exists voice_signals (
  id integer primary key autoincrement,
  room_id text not null references voice_rooms(id) on delete cascade,
  from_user_id text not null references users(id) on delete cascade,
  to_user_id text not null references users(id) on delete cascade,
  type text not null check(type in ('offer','answer','ice')),
  payload_json text not null,
  created_at integer not null
);
create index if not exists voice_signals_to on voice_signals(room_id, to_user_id, id);
create index if not exists voice_signals_created on voice_signals(room_id, created_at);

create table if not exists quiz_rooms (
  id text primary key,
  code text not null unique,
  host_id text not null references users(id),
  group_id text references groups(id) on delete set null,
  title text not null,
  description text not null default '',
  question_duration_ms integer not null default 20000,
  state text not null default 'lobby' check(state in ('lobby','active','ended')),
  current_index integer not null default 0,
  question_started_at integer,
  question_ends_at integer,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null,
  started_at integer,
  ended_at integer
);

create table if not exists quiz_questions (
  id text primary key,
  room_id text not null references quiz_rooms(id) on delete cascade,
  ordinal integer not null,
  prompt text not null,
  options_json text not null,
  correct_index integer not null,
  concept text not null default 'General',
  explanation text not null default '',
  unique(room_id, ordinal)
);

create table if not exists quiz_players (
  room_id text not null references quiz_rooms(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  display_name text not null,
  joined_at integer not null,
  total_score integer not null default 0,
  last_seen integer not null,
  primary key (room_id, user_id)
);

create table if not exists quiz_answers (
  room_id text not null references quiz_rooms(id) on delete cascade,
  question_id text not null references quiz_questions(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  choice integer not null,
  correct integer not null,
  elapsed_ms integer not null,
  points integer not null,
  answered_at integer not null,
  primary key (room_id, question_id, user_id)
);
create index if not exists quiz_answers_room on quiz_answers(room_id);

create table if not exists classrooms (
  id text primary key,
  owner_id text not null references users(id),
  name text not null,
  subject text not null default 'General',
  description text not null default '',
  join_code text not null unique,
  moderation_state text not null default 'approved',
  created_at integer not null,
  updated_at integer not null,
  archived_at integer
);

create table if not exists classroom_members (
  classroom_id text not null references classrooms(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role text not null default 'viewer' check(role in ('owner','teacher','viewer')),
  joined_at integer not null,
  primary key (classroom_id, user_id)
);
create index if not exists classroom_members_user on classroom_members(user_id);

create table if not exists assignments (
  id text primary key,
  classroom_id text not null references classrooms(id) on delete cascade,
  teacher_id text not null references users(id),
  title text not null,
  instructions text not null default '',
  concept text not null default '',
  resource_kind text not null default 'text',
  resource_id text,
  due_at integer,
  rubric_json text not null default '[]',
  status text not null default 'draft' check(status in ('draft','published','archived')),
  moderation_state text not null default 'approved',
  peer_review_anonymous integer not null default 1,
  created_at integer not null,
  updated_at integer not null,
  published_at integer
);
create index if not exists assignments_classroom on assignments(classroom_id);

create table if not exists submissions (
  id text primary key,
  assignment_id text not null references assignments(id) on delete cascade,
  student_id text not null references users(id) on delete cascade,
  content text not null default '',
  attachment_url text,
  submitted_at integer not null,
  updated_at integer not null,
  status text not null default 'submitted' check(status in ('submitted','in_review','graded')),
  moderation_state text not null default 'approved',
  score real,
  feedback text,
  teacher_override real,
  teacher_override_feedback text,
  overridden_by text references users(id),
  overridden_at integer,
  unique(assignment_id, student_id)
);
create index if not exists submissions_assignment on submissions(assignment_id);

create table if not exists peer_reviews (
  id text primary key,
  assignment_id text not null references assignments(id) on delete cascade,
  submission_id text not null references submissions(id) on delete cascade,
  reviewer_id text not null references users(id) on delete cascade,
  anonymous integer not null default 1,
  status text not null default 'assigned' check(status in ('assigned','submitted')),
  scores_json text,
  comments text,
  computed_score real,
  submitted_at integer,
  created_at integer not null,
  unique(submission_id, reviewer_id)
);
create index if not exists peer_reviews_reviewer on peer_reviews(reviewer_id, status);

create table if not exists library_items (
  id text primary key,
  author_id text not null references users(id),
  kind text not null check(kind in ('course','deck','template','notebook','study-pack')),
  title text not null,
  description text not null default '',
  subject text not null default 'General',
  tags_json text not null default '[]',
  payload_json text not null default '{}',
  status text not null default 'pending_review' check(status in ('pending_review','published','quarantined','removed','rejected')),
  moderation_notes text,
  moderated_by text references users(id),
  moderated_at integer,
  clone_count integer not null default 0,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists library_items_status on library_items(status, created_at desc);

create table if not exists library_clones (
  id text primary key,
  item_id text not null references library_items(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  kind text not null,
  title text not null,
  payload_json text not null,
  created_at integer not null
);
create index if not exists library_clones_user on library_clones(user_id, created_at desc);

create table if not exists reports (
  id text primary key,
  reporter_id text not null references users(id) on delete cascade,
  target_kind text not null,
  target_id text not null,
  reason text not null,
  details text not null default '',
  status text not null default 'open' check(status in ('open','resolved','dismissed')),
  resolution text,
  resolved_by text references users(id),
  resolved_at integer,
  created_at integer not null
);
create index if not exists reports_status on reports(status, created_at desc);

create table if not exists moderation_actions (
  id text primary key,
  actor_id text not null references users(id),
  action text not null,
  target_kind text not null,
  target_id text not null,
  reason text not null default '',
  notes text not null default '',
  created_at integer not null
);
create index if not exists moderation_actions_created on moderation_actions(created_at desc);

create table if not exists audit_log (
  id integer primary key autoincrement,
  actor_id text references users(id),
  action text not null,
  target_kind text,
  target_id text,
  metadata_json text,
  created_at integer not null
);
create index if not exists audit_log_created on audit_log(created_at desc);

create table if not exists rate_limits (
  bucket text not null,
  subject text not null,
  window_start integer not null,
  count integer not null,
  primary key (bucket, subject)
);
`;

const schema_ready_paths = new Set<string>();

const ensure_schema = (db: DatabaseSync) => {
  const path = `${process.cwd()}::collab.sqlite`;
  if (schema_ready_paths.has(path)) return;
  const version = Number(db.prepare('pragma user_version').get()?.user_version ?? 0);
  if (version < COLLAB_SCHEMA_VERSION) {
    db.exec('begin immediate');
    try {
      db.exec(SCHEMA);
      db.exec(`pragma user_version = ${COLLAB_SCHEMA_VERSION}`);
      db.prepare('insert into collab_meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run('schema_version', String(COLLAB_SCHEMA_VERSION));
      db.exec('commit');
    } catch (err) {
      if (db.isTransaction) db.exec('rollback');
      throw err;
    }
  }
  schema_ready_paths.add(path);
};

export const reset_collab_schema_cache = () => {
  schema_ready_paths.clear();
};

export const with_db = <T>(fn: (db: DatabaseSync) => T): T => {
  const db = open_db('collab.sqlite');
  try {
    ensure_schema(db);
    return fn(db);
  } finally {
    db.close();
  }
};

export const with_tx = <T>(db: DatabaseSync, fn: () => T): T => {
  db.exec('begin immediate');
  try {
    const result = fn();
    db.exec('commit');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('rollback');
    throw err;
  }
};

export const new_id = () => randomUUID();

export const sha256_hex = (value: string) => createHash('sha256').update(value).digest('hex');

export const parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const as_int = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const as_bool = (value: unknown): boolean => Number(value) === 1 || value === true;
