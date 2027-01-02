import { NextRequest } from 'next/server';
import { is_uuid, WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { search_library } from '../../../../../modules/workspace/source-search.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const parse_limit = (raw: string | null): number | undefined => {
  if (raw === null || raw === '') return undefined;
  if (!/^\d{1,2}$/.test(raw)) throw new WorkspaceError('bad_request', 'invalid limit');
  const value = Number(raw);
  if (value < 1 || value > 50) throw new WorkspaceError('bad_request', 'limit must be between 1 and 50');
  return value;
};

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const params = req.nextUrl.searchParams;
    const q = params.get('q') ?? '';
    const notebookId = params.get('notebookId');
    if (notebookId !== null && notebookId !== '' && !is_uuid(notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
    const preferSemantic = params.get('semantic') !== 'false';
    const result = await search_library(access.owner, q, {
      notebookId: notebookId ? notebookId : undefined,
      limit: parse_limit(params.get('limit')),
      preferSemantic,
      signal: req.signal,
    });
    return send(req, access.session, { ok: true, ...result });
  } catch (err) {
    return fail(err, 'library search');
  }
}
