import { NextRequest } from 'next/server';
import { z } from 'zod';
import { create_playlist, list_playlists } from '../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const input = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  return reply({ ok: true, playlists: list_playlists(session.token) });
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'playlist name required' }, 400);
  const playlist = create_playlist(session.token, parsed.data.name);
  return playlist ? reply({ ok: true, playlist }) : reply({ ok: false, error: 'could not create playlist' }, 409);
}
