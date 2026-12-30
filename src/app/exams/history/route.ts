import { NextRequest } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';
import { list_history } from '../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  return set_session(reply({ ok: true, attempts: list_history(session.token) }), req, session);
}
