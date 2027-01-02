import { NextRequest } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';
import { ExamLabError, list_mistakes } from '../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  try {
    const notebook = await list_mistakes(session.token);
    return set_session(reply({ ok: true, ...notebook }), req, session);
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    console.error('mistake notebook failed', err);
    return reply({ ok: false, error: 'mistake_notebook_unavailable', message: 'Could not load your mistake notebook.' }, 500);
  }
}
