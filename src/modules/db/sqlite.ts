import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const open_db = (name: string) => {
  const dir = join(process.cwd(), 'storage');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, name);
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec('pragma busy_timeout = 5000');
  return db;
};

export const owner_key = (token: string) => createHash('sha256').update(token).digest('hex');

type kind = 'chat' | 'quiz' | 'smartnotes' | 'exams' | 'debate' | 'debate_analysis' | 'podcast' | 'transcriber' | 'companion' | 'upload' | 'planner_generation' | 'mindmap';
type event = Record<string, unknown>;

// PIDs are only meaningful within the same kernel boot and PID namespace.
const process_scope = (() => {
  try {
    const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    const namespace = fs.readlinkSync('/proc/self/ns/pid');
    if (!boot || !namespace) throw new Error('missing process scope');
    return createHash('sha256').update(`${boot}:${namespace}`).digest('hex');
  } catch { return randomUUID(); }
})();

export const realtime_jobs = () => {
  const db = open_db('jobs.sqlite');
  db.exec(`
    create table if not exists jobs (id text primary key, kind text not null, owner text not null, subject text, active integer not null, expires integer, events text not null);
    create index if not exists jobs_active on jobs(active, kind, owner);
    create unique index if not exists jobs_chat_active on jobs(subject) where kind = 'chat' and active = 1;
    create unique index if not exists jobs_debate_active on jobs(subject) where kind in ('debate', 'debate_analysis') and active = 1;
  `);
  db.exec('begin immediate');
  try {
    const columns = db.prepare('pragma table_info(jobs)').all().map(row => row.name);
    if (!columns.includes('pid')) db.exec('alter table jobs add column pid integer');
    if (!columns.includes('scope')) db.exec('alter table jobs add column scope text');
    db.exec('commit');
  } catch (err) { db.exec('rollback'); throw err; }
  const create = db.prepare('insert into jobs (id, kind, owner, subject, active, expires, events, pid, scope) values (?, ?, ?, ?, 1, null, ?, ?, ?)');
  const get = db.prepare('select active, events, subject from jobs where id = ? and kind = ? and owner = ? and (active = 1 or expires > ?)');
  const append = db.prepare("update jobs set events = json_insert(events, '$[#]', json(?)) where id = ? and active = 1");
  const finish = db.prepare('update jobs set active = 0, expires = ? where id = ? and active = 1');
  const remove = db.prepare('delete from jobs where active = 0 and expires <= ?');
  const active = db.prepare('select count(*) as n from jobs where active = 1');
  const own = db.prepare('select count(*) as n from jobs where active = 1 and kind = ? and owner = ?');
  const active_kind = db.prepare('select count(*) as n from jobs where active = 1 and kind = ?');
  const running = db.prepare('select id, pid from jobs where active = 1 and pid is not null and scope = ?');
  const fail = db.prepare("update jobs set active = 0, expires = ?, events = json_insert(events, '$[#]', json(?)) where id = ? and active = 1 and pid = ? and scope = ?");
  let checked = 0;
  const recover = () => {
    for (const row of running.all(process_scope)) {
      const pid = Number(row.pid);
      if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid) continue;
      try { process.kill(pid, 0); }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ESRCH') fail.run(Date.now() + 300000, JSON.stringify({ type: 'error', error: 'generation interrupted' }), String(row.id), pid, process_scope);
      }
    }
    checked = Date.now();
  };
  return {
    create: (token: string, kind: kind, subject?: string) => {
      const owner = owner_key(token), id = randomUUID();
      db.exec('begin immediate');
      try {
        recover();
        remove.run(Date.now());
        const limited = kind === 'transcriber' || kind === 'companion' || kind === 'upload' || kind === 'planner_generation' || kind === 'mindmap';
        if (Number(active.get()?.n) >= 100 || (limited && Number(active_kind.get(kind)?.n) >= 4) || (kind !== 'chat' && Number(own.get(kind, owner)?.n) >= (limited ? 1 : 2))) { db.exec('rollback'); return null; }
        if (subject && db.prepare("select 1 from jobs where subject = ? and active = 1 and (kind = ? or (kind in ('debate', 'debate_analysis') and ? in ('debate', 'debate_analysis')))").get(subject, kind, kind)) { db.exec('rollback'); return null; }
        create.run(id, kind, owner, subject || null, '[]', process.pid, process_scope);
        db.exec('commit');
        return id;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    get: (token: string, kind: kind, id: string) => {
      if (Date.now() - checked > 1000) recover();
      const row = get.get(id, kind, owner_key(token), Date.now());
      return row ? { active: !!row.active, subject: row.subject, events: JSON.parse(String(row.events)) as event[] } : null;
    },
    emit: (id: string, event: event) => append.run(JSON.stringify(event), id),
    finish: (id: string) => finish.run(Date.now() + 300000, id),
    close: () => db.close()
  };
};

const lifetime = 30 * 86400000;

export const session_store = () => {
  const db = open_db('sessions.sqlite');
  db.exec('create table if not exists sessions (id text primary key, expires integer not null); create table if not exists migrations (name text primary key)');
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
      const token = crypto.randomBytes(32).toString('base64url');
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
