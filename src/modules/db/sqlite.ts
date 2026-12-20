import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const open_db = (name: string) => {
  const dir = join(process.cwd(), 'storage');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, name);
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('database file cannot be a symlink');
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0), 0o600);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error('database path is not a file');
    fs.fchmodSync(fd, 0o600);
  } finally { fs.closeSync(fd); }
  const db = new DatabaseSync(file);
  try { db.exec('pragma busy_timeout = 5000'); }
  catch (err) { db.close(); throw err; }
  return db;
};

export const owner_key = (token: string) => createHash('sha256').update(token).digest('hex');
