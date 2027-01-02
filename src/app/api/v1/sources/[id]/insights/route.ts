import { NextRequest } from 'next/server';
import { is_uuid } from '../../../../../../modules/workspace/contracts.ts';
import { get_source_insight } from '../../../../../../modules/workspace/source-intel.ts';
import { fail, not_found, read_session, send } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const insight = get_source_insight(access.owner, id);
    return insight ? send(req, access.session, { ok: true, insight }) : not_found('source not found');
  } catch (err) {
    return fail(err, 'source insights');
  }
}
