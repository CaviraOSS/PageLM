import { NextRequest } from 'next/server';
import { clear_memory } from '../../modules/ai/memory.ts';
import { owner_key } from '../../modules/db/sqlite.ts';
import { allowed, get_session, reply } from '../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  if (!await clear_memory(owner_key(session.token))) return reply({ error: 'chat busy' }, 409);
  return reply({ ok: true });
}
