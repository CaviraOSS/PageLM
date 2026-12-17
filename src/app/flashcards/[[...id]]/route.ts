import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { open_db, owner_key } from '../../../modules/db/sqlite.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const card_input = z.object({ question: z.string().trim().min(1).max(10000), answer: z.string().trim().min(1).max(10000), tag: z.string().trim().min(1).max(200) }).strict();
let database: DatabaseSync | undefined;
const db = () => {
  if (database) return database;
  const store = open_db('flashcards.sqlite');
  store.exec('create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null); create index if not exists flashcards_owner on flashcards(owner, created)');
  return database = store;
};
type context = { params: Promise<{ id?: string[] }> };

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const rows = db().prepare('select id, question, answer, tag, created from flashcards where owner = ? order by created desc, id').all(owner_key(session.token));
  return set_session(reply({ ok: true, flashcards: rows }), req, session);
}

export async function POST(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ error: 'invalid body' }, 400); }
  const parsed = card_input.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid flashcard' }, 400);
  const store = db(), owner = owner_key(session.token);
  store.exec('begin immediate');
  try {
    const count = store.prepare('select count(*) as n from flashcards where owner = ?').get(owner);
    if (Number(count?.n) >= 1000) { store.exec('rollback'); return reply({ error: 'flashcard limit reached' }, 429); }
    const card = { id: randomUUID(), ...parsed.data, created: Date.now() };
    store.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)').run(owner, card.id, card.question, card.answer, card.tag, card.created);
    store.exec('commit');
    return reply({ ok: true, flashcard: card });
  } catch (err) { store.exec('rollback'); throw err; }
}

export async function DELETE(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id;
  if (!id || id.length !== 1 || !z.uuid().safeParse(id[0]).success) return reply({ error: 'invalid id' }, 400);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  db().prepare('delete from flashcards where owner = ? and id = ?').run(owner_key(session.token), id[0]);
  return reply({ ok: true });
}
