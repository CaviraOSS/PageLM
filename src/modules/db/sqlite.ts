import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Local storage can get fucked by symlinks, loose permissions and runaway page counts.
// No-follow + 0600 + size cap keep the DB from turning into a hostile little gremlin.
export const open_db = (name: string, override?: string) => {
  const file = override ? resolve(override) : join(process.cwd(), 'storage', name);
  const dir = override ? dirname(file) : join(process.cwd(), 'storage');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('database file cannot be a symlink');
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0), 0o600);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error('database path is not a file');
    fs.fchmodSync(fd, 0o600);
  } finally { fs.closeSync(fd); }
  const db = new DatabaseSync(file);
  try {
    db.exec('pragma busy_timeout = 5000');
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

const file_usage = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string) => {
  const column = kind === 'notes' ? 'pdf' : 'audio';
  return db.prepare(`select count(*) as count, coalesce(sum(length(${column})), 0) as bytes from ${kind} where owner = ?`).get(owner);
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
export const files_full = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string) => {
  const usage = file_usage(db, kind, owner);
  return Number(usage?.count) >= file_limit('PAGELM_FILES_PER_KIND', 100) || Number(usage?.bytes) >= file_limit('PAGELM_FILE_BYTES_PER_KIND', 128 * 1048576);
};
// Check the quota and insert in one immediate transaction. Half-written PDF rows are a
// shitty way to find out someone raced the limit.
export const save_file = (db: DatabaseSync, kind: 'notes' | 'podcasts', owner: string, id: string, data: Uint8Array) => {
  const column = kind === 'notes' ? 'pdf' : 'audio';
  db.exec('begin immediate');
  try {
    const usage = file_usage(db, kind, owner);
    if (Number(usage?.count) >= file_limit('PAGELM_FILES_PER_KIND', 100) || Number(usage?.bytes) + data.length > file_limit('PAGELM_FILE_BYTES_PER_KIND', 128 * 1048576)) { db.exec('rollback'); return false; }
    db.prepare(`insert into ${kind} (id, owner, ${column}, created) values (?, ?, ?, ?)`).run(id, owner, data, Date.now());
    db.exec('commit'); return true;
  } catch (err) {
    if (db.isTransaction) db.exec('rollback');
    if (err && typeof err === 'object' && 'errcode' in err && Number(err.errcode) % 256 === 13) throw new Error('storage full');
    throw err;
  }
};
