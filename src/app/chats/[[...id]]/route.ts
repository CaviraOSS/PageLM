import { NextRequest } from 'next/server';
import { z } from 'zod';
import { chats } from '../../../modules/next/chat.ts';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const db = chats();
  const chat = id.length ? db.get(session.token, id[0]) : null;
  const res = id.length ? chat ? reply({ ok: true, chat, messages: db.messages(session.token, id[0]) }) : reply({ error: 'not found' }, 404)
    : reply({ ok: true, chats: db.list(session.token) });
  return set_session(res, req, session);
}
