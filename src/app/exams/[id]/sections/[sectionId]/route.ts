import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply } from '../../../../../modules/next/http.ts';
import { ExamLabError, save_section_answers, start_section } from '../../../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string; sectionId: string }> };

const load = async (req: NextRequest, ctx: context) => {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  return { token: session.token, params: await ctx.params };
};

export async function POST(req: NextRequest, ctx: context) {
  const access = await load(req, ctx);
  if ('ok' in access) return access;
  try {
    return reply({ ok: true, section: start_section(access.token, access.params.id, access.params.sectionId) });
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    throw err;
  }
}

export async function PUT(req: NextRequest, ctx: context) {
  const access = await load(req, ctx);
  if ('ok' in access) return access;
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid_request', message: 'Invalid submission.' }, 400); }
  try {
    return reply({ ok: true, section: save_section_answers(access.token, access.params.id, access.params.sectionId, body) });
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    throw err;
  }
}
