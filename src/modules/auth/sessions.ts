import * as fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { open_db, owner_key } from '../db/sqlite.ts';

const lifetime = 30 * 86400000;

export const session_store = () => {
  const db = open_db('sessions.sqlite');
  db.exec('create table if not exists sessions (id text primary key, expires integer not null); create table if not exists migrations (name text primary key); create table if not exists memory_owners (owner text primary key, expires integer not null)');
  const insert = db.prepare('insert or ignore into sessions (id, expires) values (?, ?)');
  const legacy = join(process.cwd(), 'sessions.json');
  db.exec('begin immediate');
  try {
    if (!db.prepare('select 1 from migrations where name = ?').get('legacy_sessions')) {
      if (fs.existsSync(legacy)) {
        if (fs.statSync(legacy).size > 5000000) throw new Error('session file too large');
        const records: unknown = JSON.parse(fs.readFileSync(legacy, 'utf8'));
        if (!Array.isArray(records)) throw new Error('invalid session file');
        for (const record of records) {
          const token = record?.session?.identifier, created = record?.session?.created;
          if (typeof token === 'string' && /^[a-zA-Z0-9]{62}$/.test(token) && Number.isFinite(created) && created <= Date.now() && created + lifetime > Date.now()) insert.run(owner_key(token), created + lifetime);
        }
      }
      db.prepare('insert into migrations values (?)').run('legacy_sessions');
    }
    db.exec('commit');
  } catch (err) { db.exec('rollback'); db.close(); throw err; }
  const get = db.prepare('select 1 from sessions where id = ? and expires > ?');
  const prune = db.prepare('delete from sessions where expires <= ?');
  const count = db.prepare('select count(*) as n from sessions');
  return {
    valid: (token: string) => /^[a-zA-Z0-9_-]{43,62}$/.test(token) && !!get.get(owner_key(token), Date.now()),
    create: () => {
      const token = randomBytes(32).toString('base64url');
      db.exec('begin immediate');
      try {
        prune.run(Date.now());
        if (Number(count.get()?.n) >= 10000) { db.exec('rollback'); return null; }
        insert.run(owner_key(token), Date.now() + lifetime);
        db.exec('commit');
        return token;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    close: () => db.close()
  };
};
