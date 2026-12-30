import { NextRequest } from 'next/server';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import { delete_attempt, get_attempt } from '../../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ attemptId: string }> };

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  const { attemptId } = await ctx.params;
  const attempt = get_attempt(session.token, attemptId);
  return attempt ? reply({ ok: true, attempt }) : reply({ ok: false, error: 'attempt not found', message: 'This result is no longer available.' }, 404);
}

export async function DELETE(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  const { attemptId } = await ctx.params;
  return delete_attempt(session.token, attemptId)
    ? reply({ ok: true })
    : reply({ ok: false, error: 'attempt not found', message: 'This result is no longer available.' }, 404);
}
