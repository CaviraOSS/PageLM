import { NextRequest } from 'next/server';
import { delete_podcast_note } from '../../../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, reply } from '../../../../../modules/next/http.ts';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string; noteId: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id, noteId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(noteId).success) return reply({ ok: false, error: 'not found' }, 404);
  return delete_podcast_note(session.token, id, noteId)
    ? reply({ ok: true })
    : reply({ ok: false, error: 'not found' }, 404);
}
