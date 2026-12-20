import { NextRequest } from 'next/server';
import { z } from 'zod';
import { delete_podcast, podcast_audio } from '../../../../../modules/audio/podcast.ts';
import { allowed, get_session, reply } from '../../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ pid: string; filename: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const { pid, filename } = await ctx.params;
  if (!z.uuid().safeParse(pid).success || filename !== 'podcast.mp3') return reply({ error: 'not found' }, 404);
  const audio = podcast_audio(session.token, pid);
  return audio ? new Response(new Uint8Array(audio), { headers: { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename="podcast.mp3"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }) : reply({ error: 'not found' }, 404);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ pid: string; filename: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req), { pid, filename } = await ctx.params;
  if (!session) return reply({ error: 'unauthorized' }, 401);
  if (!z.uuid().safeParse(pid).success || filename !== 'podcast.mp3' || !delete_podcast(session.token, pid)) return reply({ error: 'not found' }, 404);
  return reply({ ok: true });
}
