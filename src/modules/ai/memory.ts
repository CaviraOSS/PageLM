import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { memory_limit, open_db } from '../db/sqlite.ts';

declare global { var __pagelm_memory_queue: Promise<void> | undefined; }

const locked = async <t>(fn: () => Promise<t>): Promise<t> => {
  const previous = globalThis.__pagelm_memory_queue || Promise.resolve();
  let release: () => void = () => {};
  globalThis.__pagelm_memory_queue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const lock = open_db('memory-lock.sqlite');
    try {
      lock.exec('begin immediate');
      try { return await fn(); } finally { lock.exec('rollback'); }
    } finally { lock.close(); }
  } finally { release(); }
};

const path = (owner: string) => {
  if (!/^[a-f0-9]{64}$/.test(owner)) throw new Error('invalid memory owner');
  return join(process.cwd(), 'storage', `memory-${owner}.sqlite`);
};
const remove = (file: string) => {
  for (const suffix of ['-wal', '-shm', '-journal', '']) rmSync(file + suffix, { force: true });
};

const touch_owner = (owner: string) => {
  const sessions = open_db('sessions.sqlite');
  try {
    const session = sessions.prepare('select expires from sessions where id = ? and expires > ?').get(owner, Date.now());
    if (!session) throw new Error('session expired');
    sessions.prepare('insert into memory_owners (owner, expires) values (?, ?) on conflict(owner) do update set expires = excluded.expires where memory_owners.expires <> excluded.expires').run(owner, Number(session.expires));
  } finally { sessions.close(); }
};

const open_memory = async (owner: string, budget: number) => {
  const name = `memory-${owner}.sqlite`, file = path(owner);
  touch_owner(owner);
  open_db(name).close();
  const { createMemory } = await import('longmemory');
  return createMemory({ store: 'sqlite', db_path: file, user_id: owner, tenant_id: owner, max_context_tokens: budget });
};

export const recall_and_remember = (owner: string, text: string) => locked(async () => {
  const file = path(owner), name = `memory-${owner}.sqlite`;
  const memory = await open_memory(owner, 500);
  try {
    const bytes = (statSync(file, { throwIfNoEntry: false })?.size || 0) + (statSync(`${file}-wal`, { throwIfNoEntry: false })?.size || 0);
    if (bytes >= memory_limit()) throw new Error('memory storage full');
    const result = await memory.recall({ text, mode: 'strict', token_budget: 500 });
    if (!('context' in result)) throw new Error('invalid memory result');
    const context = result.context?.text || '';
    await memory.ingest({ user_id: owner, text });
    return context;
  }
  finally { await memory.close(); }
});

export const recall_memory = (owner: string, text: string, budget = 500) => locked(async () => {
  const memory = await open_memory(owner, budget);
  try {
    const result = await memory.recall({ text, mode: 'strict', token_budget: budget });
    if (!('context' in result)) throw new Error('invalid memory result');
    return result.context?.text || '';
  }
  finally { await memory.close(); }
});

export const remember_memory = (owner: string, text: string) => locked(async () => {
  const file = path(owner), name = `memory-${owner}.sqlite`;
  const memory = await open_memory(owner, 500);
  try {
    const bytes = (statSync(file, { throwIfNoEntry: false })?.size || 0) + (statSync(`${file}-wal`, { throwIfNoEntry: false })?.size || 0);
    if (bytes >= memory_limit()) throw new Error('memory storage full');
    await memory.ingest({ user_id: owner, text });
  }
  finally { await memory.close(); }
});

export const clear_memory = (owner: string) => locked(async () => {
  const file = path(owner);
  const jobs = open_db('jobs.sqlite');
  try {
    jobs.exec('begin immediate');
    try {
      const exists = jobs.prepare("select 1 from sqlite_master where type = 'table' and name = 'jobs'").get();
      if (exists && jobs.prepare("select 1 from jobs where owner = ? and kind = 'chat' and active = 1").get(owner)) { jobs.exec('rollback'); return false; }
      remove(file);
      jobs.exec('commit');
    } catch (err) { if (jobs.isTransaction) jobs.exec('rollback'); throw err; }
  } finally { jobs.close(); }
  const sessions = open_db('sessions.sqlite');
  try { sessions.prepare('delete from memory_owners where owner = ?').run(owner); }
  finally { sessions.close(); }
  return true;
});

export const prune_memory = () => locked(async () => {
  const sessions = open_db('sessions.sqlite');
  try {
    if (!sessions.prepare("select 1 from migrations where name = 'legacy_sessions'").get()) throw new Error('session migration incomplete');
    const current = sessions.prepare('select expires from sessions where id = ?');
    const known = sessions.prepare('select expires from memory_owners where owner = ?');
    const remember = sessions.prepare('insert into memory_owners (owner, expires) values (?, ?) on conflict(owner) do update set expires = excluded.expires where memory_owners.expires <> excluded.expires');
    const forget = sessions.prepare('delete from memory_owners where owner = ?');
    const dir = join(process.cwd(), 'storage'), now = Date.now();
    const owners = new Set<string>();
    for (const name of readdirSync(dir)) {
      const match = /^memory-([a-f0-9]{64})\.sqlite(?:-wal|-shm|-journal)?$/.exec(name);
      if (match) owners.add(match[1]);
    }
    for (const owner of owners) {
      const session = current.get(owner);
      if (session) remember.run(owner, Number(session.expires));
      const expiry = session?.expires ?? known.get(owner)?.expires;
      if (typeof expiry !== 'number' || expiry > now) continue;
      remove(path(owner));
      forget.run(owner);
    }
    for (const row of sessions.prepare('select owner from memory_owners where expires <= ?').all(now)) {
      if (typeof row.owner === 'string' && !owners.has(row.owner)) forget.run(row.owner);
    }
  } finally { sessions.close(); }
});
