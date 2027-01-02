import { NextRequest } from 'next/server';
import {
  deleteCustomTutor,
  updateCustomTutor,
} from '../../../../../modules/ai/custom-tutors.ts';
import { allowed, get_session, read_body, reply } from '../../../../../modules/next/http.ts';
import { WorkspaceError } from '../../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  try {
    const tutor = updateCustomTutor(session.token, id, body);
    return reply({ ok: true, tutor });
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'failed to update custom tutor' }, 500);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  try {
    const removed = deleteCustomTutor(session.token, id);
    return removed
      ? reply({ ok: true })
      : reply({ ok: false, code: 'not_found', error: 'custom tutor not found' }, 404);
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'failed to delete custom tutor' }, 500);
  }
}
