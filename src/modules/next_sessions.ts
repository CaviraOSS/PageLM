import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { owner_key } from './flashcard_store.ts';

const lifetime = 30 * 86400000;

export const session_store = () => {
  const dir = join(process.cwd(), 'storage');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'sessions.sqlite');
  const db = new DatabaseSync(file);
  fs.chmodSync(file, 0o600);
  db.exec('create table if not exists sessions (id text primary key, expires integer not null)');
  const insert = db.prepare('insert or ignore into sessions (id, expires) values (?, ?)');
  const legacy = join(process.cwd(), 'sessions.json');
  if (fs.existsSync(legacy)) {
    try {
      if (fs.statSync(legacy).size > 5000000) throw new Error('session file too large');
      const records: unknown = JSON.parse(fs.readFileSync(legacy, 'utf8'));
      if (!Array.isArray(records)) throw new Error('invalid session file');
      db.exec('begin');
      try {
        for (const record of records) {
          const token = record?.session?.identifier, created = record?.session?.created;
          if (typeof token === 'string' && /^[a-zA-Z0-9]{62}$/.test(token) && Number.isFinite(created) && created <= Date.now() && created + lifetime > Date.now()) insert.run(owner_key(token), created + lifetime);
        }
        db.exec('commit');
      } catch (err) { db.exec('rollback'); throw err; }
    } catch { console.warn('could not import legacy sessions'); }
  }
  const get = db.prepare('select 1 from sessions where id = ? and expires > ?');
  const prune = db.prepare('delete from sessions where expires <= ?');
  const count = db.prepare('select count(*) as n from sessions');
  return {
    valid: (token: string) => /^[a-zA-Z0-9_-]{43,62}$/.test(token) && !!get.get(owner_key(token), Date.now()),
    create: () => {
      const token = crypto.randomBytes(32).toString('base64url');
      db.exec('begin immediate');
      try {
        prune.run(Date.now());
        if (Number(count.get()?.n) >= 10000) { db.exec('rollback'); return null; }
        insert.run(owner_key(token), Date.now() + lifetime);
        db.exec('commit');
        return token;
      } catch (err) { db.exec('rollback'); throw err; }
    }
  };
};
