import type { DatabaseSync } from 'node:sqlite';
import { open_db } from '../db/sqlite.ts';

export type env = Record<string, string | undefined>;

const SCHEMA = `
create table if not exists response_cache (
  cache_key text primary key,
  owner text not null,
  provider text not null,
  model text not null,
  task text not null,
  prompt_hash text not null,
  sources_fingerprint text not null,
  content text not null,
  created_at integer not null,
  expires_at integer not null,
  hits integer not null default 0,
  last_hit_at integer
);
create index if not exists response_cache_owner on response_cache(owner, expires_at);

create table if not exists budget_events (
  id integer primary key autoincrement,
  at integer not null,
  owner text not null,
  task text not null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd real not null default 0,
  source text not null default 'generation'
);
create index if not exists budget_events_owner_task on budget_events(owner, task, at);

create table if not exists generation_queue (
  id text primary key,
  owner text not null,
  kind text not null default 'text',
  task text not null default 'chat',
  provider text,
  model text,
  prompt text not null,
  topic text not null default '',
  history_json text,
  schema_json text,
  options_json text,
  status text not null default 'queued',
  progress real not null default 0,
  partial text not null default '',
  result_json text,
  error text,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  cancel_requested integer not null default 0,
  resume_from_partial integer not null default 0,
  created_at integer not null,
  updated_at integer not null,
  started_at integer,
  finished_at integer
);
create index if not exists generation_queue_owner on generation_queue(owner, created_at);
create index if not exists generation_queue_status on generation_queue(status, created_at);

create table if not exists benchmark_runs (
  id text primary key,
  owner text not null,
  at integer not null,
  task text not null,
  prompt_preview text not null,
  results_json text not null
);
create index if not exists benchmark_runs_owner on benchmark_runs(owner, at);

create table if not exists mcp_servers (
  id text primary key,
  owner text not null,
  name text not null,
  transport text not null,
  command text,
  args_json text not null default '[]',
  url text,
  secrets_cipher text,
  enabled integer not null default 1,
  tools_json text not null default '[]',
  resources_json text not null default '[]',
  last_error text,
  last_discovered_at integer,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists mcp_servers_owner on mcp_servers(owner, created_at);

create table if not exists custom_tools (
  id text primary key,
  owner text not null,
  name text not null,
  description text not null default '',
  kind text not null,
  input_schema_json text not null default '{}',
  config_json text not null default '{}',
  secrets_cipher text,
  enabled integer not null default 1,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists custom_tools_owner on custom_tools(owner, created_at);

create table if not exists tool_invocations (
  id integer primary key autoincrement,
  at integer not null,
  owner text not null,
  kind text not null,
  target_id text not null,
  name text not null,
  ok integer not null,
  duration_ms integer not null default 0,
  error text
);
create index if not exists tool_invocations_owner on tool_invocations(owner, at);

create table if not exists plugins (
  owner text not null,
  id text not null,
  name text not null,
  version text not null,
  description text not null default '',
  manifest_json text not null,
  code text not null,
  enabled integer not null default 0,
  revoked integer not null default 0,
  installed_at integer not null,
  updated_at integer not null,
  primary key (owner, id)
);
create index if not exists plugins_owner on plugins(owner, installed_at);

create table if not exists plugin_notes (
  id text primary key,
  owner text not null,
  plugin_id text not null,
  title text not null,
  content text not null,
  created_at integer not null
);
create index if not exists plugin_notes_owner on plugin_notes(owner, created_at);

create table if not exists workflows (
  id text primary key,
  owner text not null,
  name text not null,
  description text not null default '',
  nodes_json text not null default '[]',
  edges_json text not null default '[]',
  created_at integer not null,
  updated_at integer not null
);
create index if not exists workflows_owner on workflows(owner, updated_at);

create table if not exists workflow_runs (
  id text primary key,
  workflow_id text not null,
  owner text not null,
  status text not null,
  input_json text not null default '{}',
  node_states_json text not null default '[]',
  output_json text,
  error text,
  started_at integer not null,
  finished_at integer
);
create index if not exists workflow_runs_workflow on workflow_runs(workflow_id, started_at);
`;

const initialized = new Set<string>();

export const open_ecosystem_db = (env: env = process.env): DatabaseSync => {
  const override = env.PAGELM_ECOSYSTEM_DB || undefined;
  const db = open_db('ecosystem.sqlite', override);
  const key = `${process.cwd()}|${override || 'default'}`;
  if (!initialized.has(key)) {
    db.exec(SCHEMA);
    initialized.add(key);
  }
  return db;
};

export const ecosystem_transaction = <T>(db: DatabaseSync, fn: () => T): T => {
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
