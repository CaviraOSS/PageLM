import { NextRequest } from 'next/server';
import { z } from 'zod';
import { card_input, flashcard_store } from '../../../modules/flashcard_store.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let cards: ReturnType<typeof flashcard_store> | undefined;
type context = { params: Promise<{ id?: string[] }> };

export async function GET(req: NextRequest, context: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await context.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  return set_session(reply({ ok: true, flashcards: (cards ||= flashcard_store()).list(session.token) }), req, session);
}

export async function POST(req: NextRequest, context: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await context.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'session required' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ error: 'invalid body' }, 400); }
  const parsed = card_input.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid flashcard' }, 400);
  const card = (cards ||= flashcard_store()).add(session.token, parsed.data);
  return card ? reply({ ok: true, flashcard: card }) : reply({ error: 'flashcard limit reached' }, 429);
}

export async function DELETE(req: NextRequest, context: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await context.params).id;
  if (!id || id.length !== 1 || !z.uuid().safeParse(id[0]).success) return reply({ error: 'invalid id' }, 400);
  const session = get_session(req);
  if (!session) return reply({ error: 'session required' }, 401);
  (cards ||= flashcard_store()).remove(session.token, id[0]);
  return reply({ ok: true });
}
