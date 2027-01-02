import { NextRequest } from 'next/server';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import { list_notebook_chats } from '../../../../../../modules/workspace/notebooks.ts';
import { fail, parse_cursor, parse_limit, read_session, send } from '../../notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    if (!is_uuid(id)) throw new WorkspaceError('not_found', 'notebook not found');
    const url = req.nextUrl.searchParams;
    const page = list_notebook_chats(access.owner, id, { cursor: parse_cursor(url.get('cursor')), limit: parse_limit(url.get('limit')) });
    return send(req, access.session, { ok: true, ...page });
  } catch (err) {
    return fail(err);
  }
}

