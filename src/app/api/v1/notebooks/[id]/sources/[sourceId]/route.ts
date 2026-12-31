import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../../modules/workspace/contracts.ts';
import { get_owned_notebook_source, with_workspace_db } from '../../../../../../../modules/workspace/db.ts';
import { put_notebook_source, unlink_notebook_source } from '../../../../../../../modules/workspace/notebooks.ts';
import { fail, not_found, read_session, send } from '../../../notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string; sourceId: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id, sourceId } = await ctx.params;
  if (!is_uuid(id) || !is_uuid(sourceId)) return not_found('source is not linked to this notebook');
  try {
    const linked = with_workspace_db(db => get_owned_notebook_source(db, access.owner, id, sourceId));
    return linked ? send(req, access.session, { ok: true, source: linked }) : not_found('source is not linked to this notebook');
  } catch (err) {
    return fail(err);
  }
}

export async function PUT(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id, sourceId } = await ctx.params;
  try {
    if (!is_uuid(id) || !is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source is not linked to this notebook');
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid source instructions');
    const source = put_notebook_source(access.owner, id, sourceId, raw);
    return send(req, access.session, { ok: true, source });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id, sourceId } = await ctx.params;
  try {
    if (!is_uuid(id) || !is_uuid(sourceId)) throw new WorkspaceError('not_found', 'source is not linked to this notebook');
    return send(req, access.session, { ok: true, ...unlink_notebook_source(access.owner, id, sourceId) });
  } catch (err) {
    return fail(err);
  }
}
