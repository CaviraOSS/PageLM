import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';
import { ExamLabError, submit_exam } from '../../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid_request', message: 'Invalid submission.' }, 400); }
  const { id } = await ctx.params;
  try {
    const attempt = await submit_exam(session.token, id, body);
    return reply({ ok: true, attempt });
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    throw err;
  }
}
