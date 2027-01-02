import type { DatabaseSync } from 'node:sqlite';
import { assert_sqlite_identifier, open_db, owner_key } from '../db/sqlite.ts';
import { assert_owner } from '../workspace/db.ts';

export const owner_of = (token: string): string => assert_owner(owner_key(token));

// All studio-suite state lives in one owner-scoped SQLite database. Engines and
// APIs always derive the owner from the session token server-side.
export const STUDIOS_SUITE_DDL = `
  create table if not exists math_runs (
    id text primary key,
    owner text not null,
    operation text not null,
    topic text not null default 'Mathematics',
    input_json text not null,
    result_json text not null,
    created integer not null
  );
  create index if not exists math_runs_owner on math_runs(owner, created desc);

  create table if not exists code_exercises (
    id text primary key,
    owner text not null,
    topic text not null,
    title text not null,
    language text not null default 'javascript',
    payload_json text not null,
    provenance_json text not null default '{}',
    created integer not null
  );
  create index if not exists code_exercises_owner on code_exercises(owner, created desc);

  create table if not exists code_attempts (
    id text primary key,
    owner text not null,
    exercise_id text not null,
    passed integer not null,
    total integer not null,
    code text not null,
    results_json text not null,
    created integer not null
  );
  create index if not exists code_attempts_owner on code_attempts(owner, created desc);

  create table if not exists answer_submissions (
    id text primary key,
    owner text not null,
    title text not null,
    input_kind text not null,
    extracted_text text not null,
    rubric_json text not null,
    result_json text not null,
    score real not null,
    max_score real not null,
    created integer not null
  );
  create index if not exists answer_submissions_owner on answer_submissions(owner, created desc);

  create table if not exists assignments (
    id text primary key,
    owner text not null,
    kind text not null,
    title text not null,
    subject text not null default '',
    payload_json text not null,
    provenance_json text not null,
    created integer not null,
    updated integer not null
  );
  create index if not exists assignments_owner on assignments(owner, updated desc);

  create table if not exists courses (
    id text primary key,
    owner text not null,
    title text not null,
    subject text not null default '',
    description text not null default '',
    payload_json text not null,
    provenance_json text not null,
    progress_json text not null default '{}',
    created integer not null,
    updated integer not null
  );
  create index if not exists courses_owner on courses(owner, updated desc);

  create table if not exists concept_nodes (
    owner text not null,
    concept_key text not null,
    label text not null,
    subject text not null default 'General',
    mastery real not null default 0,
    confidence real not null default 0,
    attempts integer not null default 0,
    sources_json text not null default '[]',
    artifacts_json text not null default '[]',
    updated integer not null,
    primary key(owner, concept_key)
  );
  create index if not exists concept_nodes_owner on concept_nodes(owner, updated desc);

  create table if not exists concept_edges (
    owner text not null,
    from_key text not null,
    to_key text not null,
    kind text not null,
    weight real not null default 1,
    primary key(owner, from_key, to_key, kind)
  );

  create table if not exists weak_concepts (
    id text primary key,
    owner text not null,
    concept text not null,
    detail text not null default '',
    attempts integer not null default 1,
    created integer not null,
    updated integer not null,
    unique(owner, concept)
  );
  create index if not exists weak_concepts_owner on weak_concepts(owner, updated desc);

  create table if not exists smartnotes_sync (
    note_id text not null,
    owner text not null,
    baseline_json text not null,
    created integer not null,
    updated integer not null,
    primary key(note_id, owner)
  );

  create table if not exists smartnotes_sync_proposals (
    id text primary key,
    note_id text not null,
    owner text not null,
    status text not null default 'pending',
    proposal_json text not null,
    created integer not null,
    updated integer not null
  );
  create index if not exists smartnotes_sync_proposals_owner on smartnotes_sync_proposals(owner, note_id, created desc);

  create table if not exists connected_loop_runs (
    id text primary key,
    owner text not null,
    notebook_id text not null,
    recommendation_json text not null,
    steps_json text not null,
    created integer not null
  );
  create index if not exists connected_loop_runs_owner on connected_loop_runs(owner, created desc);

  create table if not exists planner_proposals (
    id text primary key,
    owner text not null,
    notebook_id text not null,
    status text not null default 'pending',
    payload_json text not null,
    created integer not null,
    updated integer not null
  );
  create index if not exists planner_proposals_owner on planner_proposals(owner, updated desc);
`;

let cached: { cwd: string; db: DatabaseSync } | null = null;

export const suite_db = (): DatabaseSync => {
  const cwd = process.cwd();
  if (cached && cached.cwd === cwd) return cached.db;
  const db = open_db('studios-suite.sqlite');
  db.exec(STUDIOS_SUITE_DDL);
  cached = { cwd, db };
  return db;
};

export const with_suite_db = <T>(fn: (db: DatabaseSync) => T): T => fn(suite_db());

export const safe_parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

export const prune_owner_rows = (
  db: DatabaseSync,
  table: string,
  owner: string,
  keep: number,
  order_column = 'created',
): void => {
  const safeTable = assert_sqlite_identifier(table, 'table');
  const safeColumn = assert_sqlite_identifier(order_column, 'column');
  db.prepare(
    `delete from ${safeTable} where owner = ? and id not in (select id from ${safeTable} where owner = ? order by ${safeColumn} desc, id desc limit ?)`
  ).run(owner, owner, keep);
};

export const clamp_number = (value: unknown, min: number, max: number, fallback: number): number => {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

export const now_ms = (): number => Date.now();
