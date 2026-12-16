import { NextRequest } from 'next/server';
import { z } from 'zod';
import { card_input, flashcard_store } from '../../../modules/db/sqlite.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let store: ReturnType<typeof flashcard_store> | undefined;
const cards = () => store ||= flashcard_store();
type context = { params: Promise<{ id?: string[] }> };

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  return set_session(reply({ ok: true, flashcards: cards().list(session.token) }), req, session);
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
  const card = cards().add(session.token, parsed.data);
  return card ? reply({ ok: true, flashcard: card }) : reply({ error: 'flashcard limit reached' }, 429);
}

export async function DELETE(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id;
  if (!id || id.length !== 1 || !z.uuid().safeParse(id[0]).success) return reply({ error: 'invalid id' }, 400);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  cards().remove(session.token, id[0]);
  return reply({ ok: true });
}
