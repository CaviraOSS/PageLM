import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../../modules/workspace/contracts.ts';
import { delete_annotation, update_annotation } from '../../../../../../../modules/workspace/source-store.ts';
import { fail, not_found, read_session, send } from '../../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string; annotationId: string }> };

export async function PATCH(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id, annotationId } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  if (!is_uuid(annotationId)) return not_found('annotation not found');
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid annotation update');
    const annotation = update_annotation(access.owner, id, annotationId, raw);
    return send(req, access.session, { ok: true, annotation });
  } catch (err) {
    return fail(err, 'annotation update');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id, annotationId } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  if (!is_uuid(annotationId)) return not_found('annotation not found');
  try {
    return send(req, access.session, { ok: true, ...delete_annotation(access.owner, id, annotationId) });
  } catch (err) {
    return fail(err, 'annotation delete');
  }
}
