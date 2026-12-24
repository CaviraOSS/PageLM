import * as fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { open_db, owner_key } from '../db/sqlite.ts';

type kind = 'chat' | 'quiz' | 'flashcards' | 'smartnotes' | 'exams' | 'debate' | 'debate_analysis' | 'podcast' | 'transcriber' | 'companion' | 'upload' | 'planner_generation' | 'mindmap' | 'report' | 'video';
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
const process_info = (pid: number) => {
  try {
    const raw = readFileSync(`/proc/${pid}/stat`, 'utf8'), end = raw.lastIndexOf(')');
    if (end < 0) return null;
    const fields = raw.slice(end + 2).trim().split(/\s+/);
    if (!/^[A-Z]$/.test(fields[0] || '') || !/^\d+$/.test(fields[19] || '')) return null;
    return { state: fields[0], started: fields[19] };
  } catch { return null; }
};
const process_started = process_info(process.pid)?.started || null;
const workers = (globalThis as typeof globalThis & { __pagelm_workers?: Map<string, { id: string; db: DatabaseSync }> }).__pagelm_workers ||= new Map();

// A process keeps this lock even when a generation is paused or its event loop is blocked.
const worker_for = (dir: string) => {
  const current = workers.get(dir);
  if (current) return current.id;
  const id = randomUUID(), file = join(dir, `job-worker-${id}.sqlite`);
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_RDWR, 0o600);
  fs.closeSync(fd);
  const db = new DatabaseSync(file);
  try { db.exec('create table alive (id integer); begin immediate'); }
  catch (err) { db.close(); throw err; }
  workers.set(dir, { id, db });
  return id;
};

export const realtime_jobs = () => {
  const db = open_db('jobs.sqlite');
  const dir = join(process.cwd(), 'storage');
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
    if (!columns.includes('started')) db.exec('alter table jobs add column started text');
    if (!columns.includes('revision')) db.exec('alter table jobs add column revision integer not null default 0');
    if (!columns.includes('worker')) db.exec('alter table jobs add column worker text');
    // Older instances may still write jobs during a rolling restart.
    db.exec(`create trigger if not exists jobs_revision after update of events, active on jobs
      when new.revision = old.revision and (new.events is not old.events or new.active is not old.active)
      begin update jobs set revision = old.revision + 1 where id = new.id; end`);
    db.exec('commit');
  } catch (err) { db.exec('rollback'); throw err; }
  const create = db.prepare('insert into jobs (id, kind, owner, subject, active, expires, events, pid, scope, started, worker) values (?, ?, ?, ?, 1, null, ?, ?, ?, ?, ?)');
  const get = db.prepare('select active, events, subject from jobs where id = ? and kind = ? and owner = ? and (active = 1 or expires > ?)');
  const watch = db.prepare('select active, revision, case when revision <> ? then events else null end as events from jobs where id = ? and kind = ? and owner = ? and (active = 1 or expires > ?)');
  const append = db.prepare("update jobs set events = json_insert(events, '$[#]', json(?)), revision = revision + 1 where id = ? and active = 1");
  const finish = db.prepare('update jobs set active = 0, expires = ?, revision = revision + 1 where id = ? and active = 1');
  const remove = db.prepare('delete from jobs where active = 0 and expires <= ?');
  const active = db.prepare('select count(*) as n from jobs where active = 1');
  const own = db.prepare('select count(*) as n from jobs where active = 1 and kind = ? and owner = ?');
  const active_chat = db.prepare("select id from jobs where active = 1 and kind = 'chat' and owner = ? and subject = ?");
  const active_kind = db.prepare('select count(*) as n from jobs where active = 1 and kind = ?');
  const running = db.prepare('select id, pid, started from jobs where active = 1 and worker is null and pid is not null and scope = ?');
  const running_workers = db.prepare('select distinct worker from jobs where active = 1 and worker is not null');
  const fail_worker = db.prepare("update jobs set active = 0, expires = ?, events = json_insert(events, '$[#]', json(?)), revision = revision + 1 where active = 1 and worker = ?");
  const fail = db.prepare("update jobs set active = 0, expires = ?, events = json_insert(events, '$[#]', json(?)), revision = revision + 1 where id = ? and active = 1 and pid = ? and scope = ?");
  const pending = new Set<string>();
  let timer: NodeJS.Timeout | undefined, delay = 1000;
  // Retry one completion per tick so a failing database cannot block the whole queue repeatedly.
  const retry = () => {
    timer = undefined;
    const id = pending.values().next().value;
    if (!id) return;
    pending.delete(id);
    let wait = 0;
    try { finish.run(Date.now() + 300000, id); delay = 1000; }
    catch { pending.add(id); delay = Math.min(delay * 2, 30000); wait = delay; }
    if (pending.size) timer = setTimeout(retry, wait).unref();
  };
  let checked = 0;
  const recover = () => {
    for (const row of running_workers.all()) {
      const id = String(row.worker);
      if (!/^[a-f0-9-]{36}$/.test(id) || [...workers.values()].some(worker => worker.id === id)) continue;
      const file = join(dir, `job-worker-${id}.sqlite`);
      let probe: DatabaseSync | undefined;
      try {
        let verified = false;
        try {
          const original = fs.lstatSync(file);
          if (!original.isFile()) continue;
          probe = new DatabaseSync(`${pathToFileURL(file).href}?mode=rw`);
          probe.exec('pragma busy_timeout = 0; begin immediate');
          const current = fs.lstatSync(file);
          verified = current.isFile() && original.dev === current.dev && original.ino === current.ino;
        } catch (err) {
          // Missing, inaccessible or locked files cannot prove that a worker died.
          const code = (err as NodeJS.ErrnoException & { errcode?: number }).code;
          if (code !== 'ENOENT' && (err as { errcode?: number }).errcode !== 5 && (err as { errcode?: number }).errcode !== 6)
            console.error('job worker liveness check failed', err);
        }
        if (verified) fail_worker.run(Date.now() + 300000, JSON.stringify({ type: 'error', error: 'generation interrupted' }), id);
      } finally { probe?.close(); }
    }
    const processes = new Map<number, { dead: boolean; started: string | null }>();
    for (const row of running.all(process_scope)) {
      const pid = Number(row.pid);
      if (!Number.isSafeInteger(pid) || pid < 1) continue;
      let status = processes.get(pid);
      if (!status) {
        let dead = false;
        try { process.kill(pid, 0); } catch (err) { dead = (err as NodeJS.ErrnoException).code === 'ESRCH'; }
        const info = dead ? null : process_info(pid);
        status = { dead: dead || info?.state === 'Z' || info?.state === 'X', started: info?.started || null };
        processes.set(pid, status);
      }
      if (status.dead || (typeof row.started === 'string' && status.started && row.started !== status.started)) fail.run(Date.now() + 300000, JSON.stringify({ type: 'error', error: 'generation interrupted' }), String(row.id), pid, process_scope);
    }
    checked = Date.now();
  };
  return {
    recover,
    active_chat: (token: string, subject: string) => {
      if (Date.now() - checked > 1000) recover();
      const row = active_chat.get(owner_key(token), subject);
      return row ? String(row.id) : null;
    },
    create: (token: string, kind: kind, subject?: string) => {
      const owner = owner_key(token), id = randomUUID();
      db.exec('begin immediate');
      try {
        recover();
        remove.run(Date.now());
        const limited = kind === 'transcriber' || kind === 'companion' || kind === 'flashcards' || kind === 'upload' || kind === 'planner_generation' || kind === 'mindmap' || kind === 'report' || kind === 'video';
        // Podcasts buffer audio and notes render PDFs, so bound their aggregate memory use too.
        const heavy = kind === 'podcast' || kind === 'smartnotes';
        if (Number(active.get()?.n) >= 100 || ((limited || heavy) && Number(active_kind.get(kind)?.n) >= 4) || Number(own.get(kind, owner)?.n) >= (limited ? 1 : 2)) { db.exec('rollback'); return null; }
        if (subject && db.prepare("select 1 from jobs where subject = ? and active = 1 and (kind = ? or (kind in ('debate', 'debate_analysis') and ? in ('debate', 'debate_analysis')))").get(subject, kind, kind)) { db.exec('rollback'); return null; }
        create.run(id, kind, owner, subject || null, '[]', process.pid, process_scope, process_started, worker_for(dir));
        db.exec('commit');
        return id;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    get: (token: string, kind: kind, id: string) => {
      if (Date.now() - checked > 1000) recover();
      const row = get.get(id, kind, owner_key(token), Date.now());
      return row ? { active: !!row.active, subject: row.subject, events: JSON.parse(String(row.events)) as event[] } : null;
    },
    watch: (token: string, kind: kind, id: string, revision: number) => {
      if (Date.now() - checked > 1000) recover();
      const row = watch.get(revision, id, kind, owner_key(token), Date.now());
      return row ? { active: !!row.active, revision: Number(row.revision), events: row.events === null ? null : JSON.parse(String(row.events)) as event[] } : null;
    },
    emit: (id: string, event: event) => append.run(JSON.stringify(event), id),
    finish: (id: string) => {
      try {
        const result = finish.run(Date.now() + 300000, id);
        pending.delete(id);
        if (!pending.size) { clearTimeout(timer); timer = undefined; delay = 1000; }
        return result;
      }
      catch (err) {
        pending.add(id);
        if (!timer) timer = setTimeout(retry, delay).unref();
        throw err;
      }
    },
    close: () => { clearTimeout(timer); pending.clear(); db.close(); }
  };
};

