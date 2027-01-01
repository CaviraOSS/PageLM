import { NextRequest } from 'next/server';
import { z } from 'zod';
import { delete_playlist, get_playlist, update_playlist } from '../../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  add: z.uuid().optional(),
  remove: z.uuid().optional(),
  order: z.array(z.uuid()).max(100).optional(),
}).strict().refine(value => value.name !== undefined || value.add !== undefined || value.remove !== undefined || value.order !== undefined);

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  const playlist = get_playlist(session.token, id);
  return playlist ? reply({ ok: true, playlist }) : reply({ ok: false, error: 'not found' }, 404);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = patch.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid playlist update' }, 400);
  try {
    const playlist = update_playlist(session.token, id, parsed.data);
    return playlist ? reply({ ok: true, playlist }) : reply({ ok: false, error: 'not found' }, 404);
  } catch (err) {
    if (err instanceof Error && err.message === 'playlist full') return reply({ ok: false, error: 'playlist full' }, 409);
    if (err instanceof Error && err.message === 'not found') return reply({ ok: false, error: 'episode not found' }, 404);
    return reply({ ok: false, error: 'could not update playlist' }, 400);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  return delete_playlist(session.token, id)
    ? reply({ ok: true })
    : reply({ ok: false, error: 'not found' }, 404);
}
