import { NextRequest } from 'next/server';
import { read_body } from '../../../../modules/next/http.ts';
import { WorkspaceError } from '../../../../modules/workspace/contracts.ts';
import { create_notebook, list_notebooks } from '../../../../modules/workspace/notebooks.ts';
import { fail, parse_cursor, parse_limit, read_session, send } from './notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const url = req.nextUrl.searchParams;
    const includeArchived = url.get('includeArchived');
    if (includeArchived !== null && !['true', 'false'].includes(includeArchived)) throw new WorkspaceError('bad_request', 'invalid includeArchived');
    const page = list_notebooks(access.owner, {
      cursor: parse_cursor(url.get('cursor')),
      limit: parse_limit(url.get('limit')),
      includeArchived: includeArchived === 'true',
    });
    return send(req, access.session, { ok: true, ...page });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid notebook');
    return send(req, access.session, { ok: true, ...create_notebook(access.owner, raw) }, 201);
  } catch (err) {
    return fail(err);
  }
}
