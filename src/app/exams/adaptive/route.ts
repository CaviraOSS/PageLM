import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { ExamLabError, start_adaptive_exam } from '../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid_request', message: 'Invalid request.' }, 400); }
  try {
    const exam = await start_adaptive_exam(session.token, body);
    return set_session(reply({ ok: true, exam }, 201), req, session);
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    throw err;
  }
}
