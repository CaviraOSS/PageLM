import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { open_db, owner_key } from '../../../../../modules/db/sqlite.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ id?: string[] }> };
const input = z.object({ name: z.string().trim().min(1).max(500).optional() }).strict();
let database: DatabaseSync | undefined;
const db = () => {
  if (database) return database;
  const store = open_db('api-chats.sqlite');
  store.exec('create table if not exists chats (id text primary key, owner text not null, data text not null); create index if not exists chats_owner on chats(owner); create table if not exists migrations (name text primary key)');
  store.exec('begin immediate');
  try {
    if (!store.prepare('select 1 from migrations where name = ?').get('legacy_chats')) {
      const legacy = join(process.cwd(), 'storage', 'database', 'chats.json');
      if (existsSync(legacy)) {
        const data: unknown = JSON.parse(readFileSync(legacy, 'utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid legacy chat database');
        const insert = store.prepare('insert into chats (id, owner, data) values (?, ?, ?)');
        for (const [id, value] of Object.entries(data)) {
          if (id === 'all' || !value || typeof value !== 'object') continue;
          const row = value as Record<string, unknown>;
          if (row.id !== id || typeof row.user !== 'string' || !/^[a-f0-9]{64}$/.test(row.user)) continue;
          insert.run(id, row.user, JSON.stringify(row));
        }
      }
      store.prepare('insert into migrations values (?)').run('legacy_chats');
    }
    store.exec('commit');
    return database = store;
  } catch (err) { store.exec('rollback'); store.close(); throw err; }
};

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1) return reply({ success: false, message: 'chat not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ success: false, message: 'session limit reached' }, 503);
  const store = db(), owner = owner_key(session.token);
  const row = id.length ? store.prepare('select data from chats where owner = ? and id = ?').get(owner, id[0]) : null;
  const data = id.length ? row ? JSON.parse(String(row.data)) : null : store.prepare('select data from chats where owner = ? order by rowid desc').all(owner).map(row => JSON.parse(String(row.data)));
  const res = data === null ? reply({ success: false, message: 'chat not found' }, 404) : reply({ success: true, data });
  return set_session(res, req, session);
}

export async function POST(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ success: false, message: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ success: false, message: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ success: false, message: 'invalid chat' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ success: false, message: 'invalid chat' }, 400);
  const store = db(), owner = owner_key(session.token), now = Date.now();
  store.exec('begin immediate');
  try {
    if (Number(store.prepare('select count(*) as n from chats where owner = ?').get(owner)?.n) >= 1000) { store.exec('rollback'); return reply({ success: false, message: 'chat limit reached' }, 429); }
    const chat = { id: `chat_${randomUUID()}`, user: owner, name: parsed.data.name || 'New chat', time: { created: now, accessed: now, modified: now }, messages: [], sources: [] };
    store.prepare('insert into chats (id, owner, data) values (?, ?, ?)').run(chat.id, owner, JSON.stringify(chat));
    store.exec('commit');
    return reply({ success: true, data: chat });
  } catch (err) { store.exec('rollback'); throw err; }
}
