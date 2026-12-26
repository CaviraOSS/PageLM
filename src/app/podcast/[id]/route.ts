import { NextRequest } from 'next/server';
import { z } from 'zod';
import { podcast_record } from '../../../modules/audio/podcast.ts';
import { allowed, get_session, reply } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return reply({ error: 'not found' }, 404);
  const record = podcast_record(session.token, id);
  return record ? reply({ ok: true, podcast: record }) : reply({ error: 'not found' }, 404);
}
