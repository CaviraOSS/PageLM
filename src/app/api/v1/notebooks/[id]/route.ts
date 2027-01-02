import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { get_notebook_detail, update_notebook } from '../../../../../modules/workspace/notebooks.ts';
import { realtime_jobs } from '../../../../../modules/realtime/jobs.ts';
import { fail, not_found, read_session, send } from '../notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    const detail = is_uuid(id) ? get_notebook_detail(access.owner, id) : null;
    return detail ? send(req, access.session, { ok: true, ...detail }) : not_found('notebook not found');
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    if (!is_uuid(id)) throw new WorkspaceError('not_found', 'notebook not found');
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid notebook update');
    const jobs = realtime_jobs();
    const token = access.session.token;
    const detail = update_notebook(access.owner, id, raw, { isChatBusy: chatId => Boolean(jobs.active_chat(token, chatId)) });
    return send(req, access.session, { ok: true, ...detail });
  } catch (err) {
    return fail(err);
  }
}
