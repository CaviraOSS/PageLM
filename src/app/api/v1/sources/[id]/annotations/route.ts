import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import { create_annotation, list_annotations } from '../../../../../../modules/workspace/source-store.ts';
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
    return send(req, access.session, { ok: true, items: list_annotations(access.owner, id) });
  } catch (err) {
    return fail(err, 'source annotations');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid annotation');
    const annotation = create_annotation(access.owner, id, raw);
    return send(req, access.session, { ok: true, annotation }, 201);
  } catch (err) {
    return fail(err, 'annotation create');
  }
}
