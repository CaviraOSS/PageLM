import { NextRequest } from 'next/server';
import { z } from 'zod';
import { add_podcast_note, list_podcast_notes } from '../../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const input = z.object({
  kind: z.enum(['bookmark', 'note']).optional(),
  time: z.number().finite().min(0).max(86400),
  turn: z.number().int().min(0).max(200),
  text: z.string().trim().min(1).max(2000),
}).strict();

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  const notes = list_podcast_notes(session.token, id);
  return notes ? reply({ ok: true, notes }) : reply({ ok: false, error: 'not found' }, 404);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid note' }, 400);
  const notes = list_podcast_notes(session.token, id);
  if (!notes) return reply({ ok: false, error: 'not found' }, 404);
  const note = add_podcast_note(session.token, id, parsed.data);
  return note ? reply({ ok: true, note }) : reply({ ok: false, error: 'notes full' }, 409);
}
