import { NextRequest } from 'next/server';
import { is_uuid, WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { delete_source, get_source_detail } from '../../../../../modules/workspace/sources.ts';
import { fail, not_found, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    const source = is_uuid(id) ? get_source_detail(access.owner, id) : null;
    return source ? send(req, access.session, { ok: true, source }) : not_found('source not found');
  } catch (err) {
    return fail(err, 'source request');
  }
}

// Owner-wide deletion: strips bytes, text, links and compatibility documents, keeping a provenance tombstone.
export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    if (!is_uuid(id)) throw new WorkspaceError('not_found', 'source not found');
    return send(req, access.session, { ok: true, ...delete_source(access.owner, id) });
  } catch (err) {
    return fail(err, 'source delete');
  }
}
