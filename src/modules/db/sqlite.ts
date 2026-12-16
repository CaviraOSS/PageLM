import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { chmodSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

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

let podcast_db: DatabaseSync | undefined;
const podcasts = () => {
  if (podcast_db) return podcast_db;
  const db = open_db('podcasts.sqlite');
  db.exec('create table if not exists podcasts (id text primary key, owner text not null, audio blob not null, created integer not null)');
  return podcast_db = db;
};
export const save_podcast = (token: string, id: string, audio: Uint8Array) => podcasts().prepare('insert into podcasts values (?, ?, ?, ?)').run(id, owner_key(token), audio, Date.now());
export const podcast_audio = (token: string, id: string) => {
  const row = podcasts().prepare('select audio from podcasts where id = ? and owner = ?').get(id, owner_key(token));
  return row?.audio instanceof Uint8Array ? row.audio : null;
};

export const card_input = z.object({ question: z.string().trim().min(1).max(10000), answer: z.string().trim().min(1).max(10000), tag: z.string().trim().min(1).max(200) }).strict();

export const flashcard_store = () => {
  const db = open_db('flashcards.sqlite');
  db.exec('create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null); create index if not exists flashcards_owner on flashcards(owner, created)');
  const list = db.prepare('select id, question, answer, tag, created from flashcards where owner = ? order by created desc, id');
  const add = db.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)');
  const count = db.prepare('select count(*) as n from flashcards where owner = ?');
  const remove = db.prepare('delete from flashcards where owner = ? and id = ?');
  return {
    list: (token: string) => list.all(owner_key(token)),
    add: (token: string, data: z.infer<typeof card_input>) => {
      const key = owner_key(token);
      db.exec('begin immediate');
      try {
        if (Number(count.get(key)?.n) >= 1000) { db.exec('rollback'); return null; }
        const card = { id: crypto.randomUUID(), ...data, created: Date.now() };
        add.run(key, card.id, card.question, card.answer, card.tag, card.created);
        db.exec('commit');
        return card;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    remove: (token: string, id: string) => remove.run(owner_key(token), id)
  };
};

export const chat_store = () => {
  const db = open_db('chats.sqlite');
  db.exec(`pragma busy_timeout = 5000; create table if not exists chats (id text primary key, owner text not null, title text not null, at integer not null);
    create index if not exists chats_owner on chats(owner, at desc);
    create table if not exists messages (seq integer primary key, chat text not null, role text not null, content text not null, at integer not null);
    create index if not exists messages_chat on messages(chat, seq);
    create table if not exists documents (chat text not null, filename text not null, content text not null);
    create index if not exists documents_chat on documents(chat);`);
  const get = db.prepare('select id, title, at from chats where owner = ? and id = ?');
  const list = db.prepare('select id, title, at from chats where owner = ? order by at desc limit 50');
  const create = db.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)');
  const add = db.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)');
  const touch = db.prepare('update chats set at = ? where owner = ? and id = ?');
  const messages = db.prepare('select role, content, at from messages where chat = ? order by seq');
  const count = db.prepare('select count(*) as n from messages where chat = ?');
  const count_chats = db.prepare('select count(*) as n from chats where owner = ?');
  const documents = db.prepare('select filename, content from documents where chat = ?');
  const add_document = db.prepare('insert into documents (chat, filename, content) values (?, ?, ?)');
  return {
    begin_turn: (token: string, requested: string | undefined, question: string, files: { filename: string; content: string }[], new_id?: string) => {
      const key = owner_key(token), id = requested || new_id || crypto.randomUUID(), at = Date.now();
      db.exec('begin immediate');
      try {
        if (requested && !get.get(key, id)) { db.exec('rollback'); return null; }
        if (!requested) create.run(id, key, question.slice(0, 60), at);
        if (documents.all(id).length + files.length > 8) { db.exec('rollback'); return null; }
        for (const file of files) add_document.run(id, file.filename, file.content);
        add.run(id, 'user', question, at);
        touch.run(at, key, id);
        db.exec('commit');
        return id;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    create: (token: string, title: string, files: { filename: string; content: string }[] = []) => {
      const id = crypto.randomUUID(), at = Date.now();
      db.exec('begin');
      try {
        create.run(id, owner_key(token), title.slice(0, 60), at);
        for (const file of files) add_document.run(id, file.filename, file.content);
        db.exec('commit');
      } catch (err) { db.exec('rollback'); throw err; }
      return { id, title: title.slice(0, 60), at };
    },
    get: (token: string, id: string) => get.get(owner_key(token), id),
    list: (token: string) => list.all(owner_key(token)),
    count: (id: string) => Number(count.get(id)?.n),
    count_chats: (token: string) => Number(count_chats.get(owner_key(token))?.n),
    messages: (token: string, id: string) => get.get(owner_key(token), id) ? messages.all(id) : null,
    documents: (token: string, id: string) => get.get(owner_key(token), id) ? documents.all(id) : null,
    add_documents: (token: string, id: string, files: { filename: string; content: string }[]) => {
      if (!get.get(owner_key(token), id)) return false;
      db.exec('begin');
      try {
        if (documents.all(id).length + files.length > 8) { db.exec('rollback'); return false; }
        for (const file of files) add_document.run(id, file.filename, file.content);
        db.exec('commit');
        return true;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    add: (token: string, id: string, role: 'user' | 'assistant', content: string) => {
      const key = owner_key(token);
      if (!get.get(key, id)) return false;
      const at = Date.now();
      db.exec('begin');
      try { add.run(id, role, content, at); touch.run(at, key, id); db.exec('commit'); return true; }
      catch (err) { db.exec('rollback'); throw err; }
    },
    close: () => db.close()
  };
};

export type debate = { id: string; topic: string; position: 'for' | 'against'; messages: { role: 'user' | 'assistant'; content: string; timestamp: number }[]; createdAt: number; status?: 'active' | 'user_surrendered' | 'ai_conceded' | 'completed'; winner?: 'user' | 'ai' | 'draw' };
export const debate_store = () => {
  const db = open_db('debates.sqlite');
  db.exec(`create table if not exists debates (id text primary key, owner text not null, data text not null, created integer not null);
    create index if not exists debates_owner on debates(owner, created desc);
    create table if not exists debate_events (seq integer primary key autoincrement, owner text not null, debate text not null, channel text not null, at integer not null, data text not null);
    create index if not exists debate_events_stream on debate_events(owner, debate, channel, seq);
    create index if not exists debate_events_at on debate_events(at)`);
  const get = db.prepare('select data from debates where owner = ? and id = ?');
  const update = db.prepare('update debates set data = ? where owner = ? and id = ? and data = ?');
  const event = db.prepare('insert into debate_events (owner, debate, channel, at, data) values (?, ?, ?, ?, ?)');
  return {
    create: (token: string, topic: string, position: debate['position']) => {
      const value: debate = { id: randomUUID(), topic, position, messages: [], createdAt: Date.now(), status: 'active' };
      db.prepare('insert into debates values (?, ?, ?, ?)').run(value.id, owner_key(token), JSON.stringify(value), value.createdAt);
      return value;
    },
    get: (token: string, id: string) => { const row = get.get(owner_key(token), id); return row ? String(row.data) : null; },
    list: (token: string) => db.prepare('select data from debates where owner = ? order by created desc limit 1000').all(owner_key(token)).map(row => JSON.parse(String(row.data)) as debate),
    update: (token: string, value: debate, previous: string) => !!update.run(JSON.stringify(value), owner_key(token), value.id, previous).changes,
    remove: (token: string, id: string) => !!db.prepare('delete from debates where owner = ? and id = ?').run(owner_key(token), id).changes,
    emit: (token: string, id: string, channel: string, data: object) => {
      db.prepare('delete from debate_events where at < ?').run(Date.now() - 3600000);
      event.run(owner_key(token), id, channel, Date.now(), JSON.stringify(data));
    },
    latest: (token: string, id: string, channel: string) => Number(db.prepare('select coalesce(max(seq), 0) as seq from debate_events where owner = ? and debate = ? and channel = ?').get(owner_key(token), id, channel)?.seq || 0),
    after: (token: string, id: string, channel: string, seq: number) => db.prepare('select seq, data from debate_events where owner = ? and debate = ? and channel = ? and seq > ? order by seq limit 100').all(owner_key(token), id, channel, seq).map(row => ({ seq: Number(row.seq), data: String(row.data) })),
    close: () => db.close()
  };
};

type kind = 'chat' | 'quiz' | 'smartnotes' | 'exams' | 'debate' | 'debate_analysis' | 'podcast';
type event = Record<string, unknown>;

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
    if (!db.prepare('pragma table_info(jobs)').all().some(row => row.name === 'pid')) db.exec('alter table jobs add column pid integer');
    db.exec('commit');
  } catch (err) { db.exec('rollback'); throw err; }
  const create = db.prepare('insert into jobs (id, kind, owner, subject, active, expires, events, pid) values (?, ?, ?, ?, 1, null, ?, ?)');
  const get = db.prepare('select active, events, subject from jobs where id = ? and kind = ? and owner = ? and (active = 1 or expires > ?)');
  const append = db.prepare("update jobs set events = json_insert(events, '$[#]', json(?)) where id = ? and active = 1");
  const finish = db.prepare('update jobs set active = 0, expires = ? where id = ? and active = 1');
  const remove = db.prepare('delete from jobs where active = 0 and expires <= ?');
  const active = db.prepare('select count(*) as n from jobs where active = 1');
  const own = db.prepare('select count(*) as n from jobs where active = 1 and kind = ? and owner = ?');
  const running = db.prepare('select id, pid from jobs where active = 1 and pid is not null');
  const fail = db.prepare("update jobs set active = 0, expires = ?, events = json_insert(events, '$[#]', json(?)) where id = ? and active = 1 and pid = ?");
  let checked = 0;
  const recover = () => {
    for (const row of running.all()) {
      const pid = Number(row.pid);
      if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid) continue;
      try { process.kill(pid, 0); }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ESRCH') fail.run(Date.now() + 300000, JSON.stringify({ type: 'error', error: 'generation interrupted' }), String(row.id), pid);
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
        if (Number(active.get()?.n) >= 100 || (kind !== 'chat' && Number(own.get(kind, owner)?.n) >= 2)) { db.exec('rollback'); return null; }
        if (subject && db.prepare("select 1 from jobs where subject = ? and active = 1 and (kind = ? or (kind in ('debate', 'debate_analysis') and ? in ('debate', 'debate_analysis')))").get(subject, kind, kind)) { db.exec('rollback'); return null; }
        create.run(id, kind, owner, subject || null, '[]', process.pid);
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

let database: ReturnType<typeof open_db> | undefined;
const db = () => {
  if (database) return database;
  const store = open_db('smartnotes.sqlite');
  store.exec('create table if not exists notes (id text primary key, owner text not null, pdf blob not null, created integer not null); create index if not exists notes_owner on notes(owner, created)');
  return database = store;
};
export const save_notes = (token: string, id: string, bytes: Uint8Array) => db().prepare('insert into notes (id, owner, pdf, created) values (?, ?, ?, ?)').run(id, owner_key(token), bytes, Date.now());
export const get_notes = (token: string, id: string) => {
  const row = db().prepare('select pdf from notes where id = ? and owner = ?').get(id, owner_key(token));
  return row?.pdf instanceof Uint8Array ? row.pdf : null;
};

export const planner_db = () => {
  const db = open_db('planner.sqlite');
  db.exec(`pragma foreign_keys = on;
    create table if not exists tasks (id text primary key, owner text not null, due text not null, data text not null);
    create index if not exists tasks_owner_due on tasks(owner, due);
    create table if not exists task_files (id text primary key, task text not null references tasks(id) on delete cascade, data blob not null);
    create index if not exists task_files_task on task_files(task);
    create table if not exists study_sessions (id text primary key, owner text not null, task text not null references tasks(id) on delete cascade, data text not null, status text not null);
    create table if not exists planner_events (seq integer primary key autoincrement, owner text not null, at integer not null, data text not null);
    create index if not exists planner_events_owner on planner_events(owner, seq);
    create index if not exists planner_events_at on planner_events(at)`);
  return db;
};

export const planner_events = () => {
  const db = planner_db();
  const latest = db.prepare('select coalesce(max(seq), 0) as seq from planner_events where owner = ?');
  const after = db.prepare('select seq, data from planner_events where owner = ? and seq > ? order by seq limit 100');
  return {
    latest: (token: string) => Number(latest.get(owner_key(token))?.seq || 0),
    after: (token: string, seq: number) => after.all(owner_key(token), seq).map(row => ({ seq: Number(row.seq), data: String(row.data) })),
    close: () => db.close()
  };
};

const lifetime = 30 * 86400000;

export const session_store = () => {
  const db = open_db('sessions.sqlite');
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

export const api_chat_store = () => {
  const dir = join(process.cwd(), 'storage');
  const db = open_db('api-chats.sqlite');
  db.exec('create table if not exists chats (id text primary key, owner text not null, data text not null); create index if not exists chats_owner on chats(owner); create table if not exists migrations (name text primary key)');
  const insert = db.prepare('insert into chats (id, owner, data) values (?, ?, ?)');
  const legacy = join(dir, 'database', 'chats.json');
  db.exec('begin immediate');
  try {
    if (!db.prepare('select 1 from migrations where name = ?').get('legacy_chats')) {
      if (existsSync(legacy)) {
        const data: unknown = JSON.parse(readFileSync(legacy, 'utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid legacy chat database');
        for (const [id, value] of Object.entries(data)) {
          if (id === 'all' || !value || typeof value !== 'object') continue;
          const row = value as Record<string, unknown>;
          if (row.id !== id || typeof row.user !== 'string' || !/^[a-f0-9]{64}$/.test(row.user)) continue;
          insert.run(id, row.user, JSON.stringify(row));
        }
      }
      db.prepare('insert into migrations values (?)').run('legacy_chats');
    }
    db.exec('commit');
  } catch (err) { db.exec('rollback'); db.close(); throw err; }
  const list = db.prepare('select data from chats where owner = ? order by rowid desc');
  const get = db.prepare('select data from chats where owner = ? and id = ?');
  return {
    list: (token: string) => list.all(owner_key(token)).map(row => JSON.parse(String(row.data))),
    get: (token: string, id: string) => {
      const row = get.get(owner_key(token), id);
      return row ? JSON.parse(String(row.data)) : null;
    },
    create: (token: string, name?: string) => {
      const now = Date.now(), owner = owner_key(token);
      const chat = { id: `chat_${randomUUID()}`, user: owner, name: name || 'New chat', time: { created: now, accessed: now, modified: now }, messages: [], sources: [] };
      insert.run(chat.id, owner, JSON.stringify(chat));
      return chat;
    }
  };
};

export const get_attachment = (token: string, reference: string) => {
  const [, , task_id, , file_id] = reference.split('/');
  const db = new DatabaseSync(join(process.cwd(), 'storage', 'planner.sqlite'), { readOnly: true });
  try {
    const row = db.prepare('select f.data, t.data as task from task_files f join tasks t on t.id = f.task where t.owner = ? and t.id = ? and f.id = ?').get(owner_key(token), task_id, file_id);
    if (!row || !(row.data instanceof Uint8Array)) throw new Error('file not found');
    const task: unknown = JSON.parse(String(row.task));
    const metadata = z.object({ files: z.array(z.object({ id: z.string(), mimeType: z.string() })).optional() }).safeParse(task);
    const mime = metadata.success && metadata.data.files?.find(file => file.id === file_id)?.mimeType;
    if (!mime) throw new Error('file not found');
    return { mime, data: Buffer.from(row.data) };
  } finally { db.close(); }
};
