import { NextRequest } from 'next/server';
import { is_uuid } from '../../../../../../modules/workspace/contracts.ts';
import { get_notebook_progress } from '../../../../../../modules/workspace/progress.ts';
import { fail, not_found, read_session, send } from '../../notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('notebook not found');
  try {
    return send(req, access.session, { ok: true, ...get_notebook_progress(access.owner, id) });
  } catch (err) {
    return fail(err);
  }
}
