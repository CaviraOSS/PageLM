import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import { add_user_tag, get_source_insight, remove_tag } from '../../../../../../modules/workspace/source-intel.ts';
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
    if (!insight) return not_found('source not found');
    return send(req, access.session, { ok: true, tags: insight.tags });
  } catch (err) {
    return fail(err, 'source tags');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid tag request');
    const tag = add_user_tag(access.owner, id, (raw as { tag?: unknown }).tag);
    return send(req, access.session, { ok: true, tags: tag });
  } catch (err) {
    return fail(err, 'source tag add');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const paramTag = req.nextUrl.searchParams.get('tag');
    let rawTag: unknown = paramTag;
    if (rawTag === null) {
      const raw = await read_body(req);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid tag request');
      rawTag = (raw as { tag?: unknown }).tag;
    }
    const tags = remove_tag(access.owner, id, rawTag);
    return send(req, access.session, { ok: true, tags });
  } catch (err) {
    return fail(err, 'source tag remove');
  }
}
