import { NextRequest } from 'next/server';
import { z } from 'zod';
import { delete_chat, get_chat, list_chats } from '../../../modules/next/chat.ts';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const cursor = req.nextUrl.searchParams.get('before');
  if (cursor !== null && (!id.length || !/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) return reply({ error: 'invalid cursor' }, 400);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const data = id.length ? get_chat(session.token, id[0], cursor === null ? undefined : Number(cursor)) : null;
  const res = id.length ? data ? reply({ ok: true, ...data }) : reply({ error: 'not found' }, 404)
    : reply({ ok: true, chats: list_chats(session.token) });
  return set_session(res, req, session);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (!z.uuid().safeParse(id[0]).success || (id.length !== 1 && !(id.length === 3 && id[1] === 'documents' && z.uuid().safeParse(id[2]).success))) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const result = delete_chat(session.token, id[0], id[2]);
  return result === 'ok' ? reply({ ok: true }) : reply({ error: result }, result === 'chat busy' ? 409 : result === 'unsafe storage mode' ? 503 : 404);
}
