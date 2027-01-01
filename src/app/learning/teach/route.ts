import type { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';
import { teach_concept } from '../../../modules/ai/learning.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid body' }, 400); }
  try {
    const result = await teach_concept(session.token, body, { signal: req.signal });
    return reply({ ok: true, ...result });
  } catch {
    return reply({ ok: false, error: 'invalid teach request' }, 400);
  }
}
