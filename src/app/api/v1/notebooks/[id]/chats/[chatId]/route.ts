import { NextRequest } from 'next/server';
import { WorkspaceError } from '../../../../../../../modules/workspace/contracts.ts';
import { move_chat } from '../../../../../../../modules/workspace/notebooks.ts';
import { realtime_jobs } from '../../../../../../../modules/realtime/jobs.ts';
import { fail, read_session, send } from '../../../notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string; chatId: string }> };

// Moves a chat into the notebook in the path. An archived or foreign destination is never a valid target.
export async function PATCH(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id, chatId } = await ctx.params;
  try {
    if (!id) throw new WorkspaceError('not_found', 'notebook not found');
    const jobs = realtime_jobs();
    const token = access.session.token;
    const result = move_chat(access.owner, id, chatId, { isBusy: subject => Boolean(jobs.active_chat(token, subject)) });
    return send(req, access.session, { ok: true, ...result });
  } catch (err) {
    return fail(err);
  }
}
