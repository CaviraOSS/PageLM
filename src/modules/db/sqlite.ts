import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const SAFE_ROLLBACK_JOURNAL_MODES = ['delete', 'truncate', 'persist'] as const;

export class UnsafeStorageModeError extends Error {
  readonly code = 'unsafe_storage_mode' as const;
  readonly status = 503 as const;
  constructor(readonly schema: string, readonly journalMode: string) {
    super(`unsafe storage mode on ${schema}: ${journalMode || 'unknown'}`);
    this.name = 'UnsafeStorageModeError';
  }
}

export const assert_sqlite_identifier = (name: string, label = 'identifier') => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`invalid sqlite ${label}: ${name}`);
  return name;
};

export const is_safe_journal_mode = (mode: unknown): boolean =>
  typeof mode === 'string' && (SAFE_ROLLBACK_JOURNAL_MODES as readonly string[]).includes(mode.toLowerCase());

export const verify_journal_modes = (db: DatabaseSync, schemas: readonly string[] = ['main']): void => {
  for (const rawSchema of schemas) {
    const schema = assert_sqlite_identifier(rawSchema, 'schema');
    const mode = db.prepare(`pragma ${schema}.journal_mode`).get()?.journal_mode;
    if (!is_safe_journal_mode(mode)) {
      throw new UnsafeStorageModeError(schema, typeof mode === 'string' ? mode : String(mode ?? 'unknown'));
    }
  }
};

export const verify_foreign_keys_on = (db: DatabaseSync): void => {
  if (Number(db.prepare('pragma foreign_keys').get()?.foreign_keys) === 1) return;
  if (!db.isTransaction) {
    db.exec('pragma foreign_keys = on');
    if (Number(db.prepare('pragma foreign_keys').get()?.foreign_keys) === 1) return;
  }
  throw new Error('sqlite foreign_keys must be enabled');
};

export const is_sqlite_full_error = (err: unknown): boolean =>
  !!(err && typeof err === 'object' && 'errcode' in err && Number((err as { errcode?: unknown }).errcode) % 256 === 13);

export const is_sqlite_constraint_error = (err: unknown): boolean =>
  !!(err && typeof err === 'object' && 'errcode' in err && Number((err as { errcode?: unknown }).errcode) % 256 === 19);

export const is_sqlite_busy_error = (err: unknown): boolean => {
  if (!err || typeof err !== 'object' || !('errcode' in err)) return false;
  const code = Number((err as { errcode?: unknown }).errcode) % 256;
  return code === 5 || code === 6;
};

export const ensure_db_file = (name: string, override?: string): string => {
  const file = override ? resolve(override) : join(process.cwd(), 'storage', name);
  const dir = override ? dirname(file) : join(process.cwd(), 'storage');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('database file cannot be a symlink');
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0), 0o600);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error('database path is not a file');
    fs.fchmodSync(fd, 0o600);
  } finally { fs.closeSync(fd); }
  return file;
};

// Local storage can get fucked by symlinks, loose permissions and runaway page counts.
// No-follow + 0600 + size cap keep the DB from turning into a hostile little gremlin.
export const open_db = (name: string, override?: string) => {
  const file = ensure_db_file(name, override);
  const db = new DatabaseSync(file);
  try {
    db.exec('pragma busy_timeout = 5000');
    verify_foreign_keys_on(db);
    if (!override && (name === 'smartnotes.sqlite' || name === 'podcasts.sqlite')) {
      const size = Number(db.prepare('pragma page_size').get()?.page_size);
      const pages = Math.min(4294967294, Math.max(1, Math.floor(file_limit('PAGELM_GENERATED_DB_BYTES', 2 * 1024 ** 3) / size)));
      db.exec(`pragma max_page_count = ${pages}`);
    }
  }
  catch (err) { db.close(); throw err; }
  return db;
};

export const owner_key = (token: string) => createHash('sha256').update(token).digest('hex');

export const file_cursor = (raw: string | null) => {
  if (raw === null) return null;
  const match = /^(0|[1-9]\d{0,15}):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.exec(raw);
  if (!match || !Number.isSafeInteger(Number(match[1]))) return false;
  return { at: Number(match[1]), id: match[2] };
};
export const list_files = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string, cursor: { at: number; id: string } | null) => {
  const column = kind === 'notes' ? 'pdf' : 'audio';
  const rows = db.prepare(`select id, created, length(${column}) as size from ${kind} where owner = ? and (? is null or created > ? or (created = ? and id > ?)) order by created, id limit 101`).all(owner, cursor?.at ?? null, cursor?.at ?? null, cursor?.at ?? null, cursor?.id ?? '');
  const files = rows.slice(0, 100), last = files.at(-1);
  return { files, next: rows.length > 100 && last ? `${last.created}:${last.id}` : null };
};

const file_usage = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string, schema = 'main') => {
  const column = kind === 'notes' ? 'pdf' : 'audio';
  const target = assert_sqlite_identifier(schema, 'schema');
  return db.prepare(`select count(*) as count, coalesce(sum(length(${column})), 0) as bytes from ${target}.${kind} where owner = ?`).get(owner);
};

const file_limit = (name: string, fallback: number) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(value)) throw new Error(`invalid ${name}`);
  return value;
};
export const source_limit = () => file_limit('PAGELM_SOURCE_BYTES_PER_SESSION', 128 * 1048576);
export const chat_document_limit = () => file_limit('PAGELM_CHAT_DOCUMENT_BYTES', 1600000);
export const embedding_limit = () => file_limit('PAGELM_EMBEDDING_BYTES_PER_SESSION', 128 * 1048576);
export const memory_limit = () => file_limit('PAGELM_MEMORY_BYTES_PER_SESSION', 16 * 1048576);
export const files_per_kind_limit = () => file_limit('PAGELM_FILES_PER_KIND', 100);
export const file_bytes_per_kind_limit = () => file_limit('PAGELM_FILE_BYTES_PER_KIND', 128 * 1048576);
export const files_full = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string, schema = 'main') => {
  const usage = file_usage(db, kind, owner, schema);
  return Number(usage?.count) >= files_per_kind_limit() || Number(usage?.bytes) >= file_bytes_per_kind_limit();
};
export const save_file_in_tx = (
  db: DatabaseSync,
  kind: 'notes' | 'podcasts',
  owner: string,
  id: string,
  data: Uint8Array,
  options: { schema?: string; created?: number } = {}
): boolean => {
  if (!db.isTransaction) throw new Error('save_file_in_tx requires an active transaction');
  const column = kind === 'notes' ? 'pdf' : 'audio';
  const target = assert_sqlite_identifier(options.schema ?? 'main', 'schema');
  try {
    const usage = file_usage(db, kind, owner, target);
    if (Number(usage?.count) >= files_per_kind_limit() || Number(usage?.bytes) + data.length > file_bytes_per_kind_limit()) {
      return false;
    }
    db.prepare(`insert into ${target}.${kind} (id, owner, ${column}, created) values (?, ?, ?, ?)`).run(id, owner, data, options.created ?? Date.now());
    return true;
  } catch (err) {
    if (is_sqlite_full_error(err)) throw new Error('storage full');
    throw err;
  }
};
// Check the quota and insert in one immediate transaction. Half-written PDF rows are a
// shitty way to find out someone raced the limit.
export const save_file = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string, id: string, data: Uint8Array) => {
  db.exec('begin immediate');
  try {
    const saved = save_file_in_tx(db, kind, owner, id, data);
    if (!saved) { db.exec('rollback'); return false; }
    db.exec('commit');
    return true;
  } catch (err) {
    if (db.isTransaction) db.exec('rollback');
    throw err;
  }
};
