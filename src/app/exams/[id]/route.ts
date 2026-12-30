import { NextRequest } from 'next/server';
import { allowed, get_session, reply } from '../../../modules/next/http.ts';
import { get_exam } from '../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  const { id } = await ctx.params;
  const exam = get_exam(session.token, id);
  return exam ? reply({ ok: true, exam }) : reply({ ok: false, error: 'exam not found', message: 'This exam is no longer available.' }, 404);
}
