import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { compare_sources } from '../../../../../modules/workspace/source-compare.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid comparison request');
    const body = raw as { sourceIds?: unknown; synthesize?: unknown };
    if (!Array.isArray(body.sourceIds) || body.sourceIds.some(id => typeof id !== 'string')) {
      throw new WorkspaceError('bad_request', 'sourceIds must be an array of source IDs');
    }
    const comparison = await compare_sources(access.owner, body.sourceIds as string[], {
      synthesize: body.synthesize === true,
      signal: req.signal,
    });
    return send(req, access.session, { ok: true, comparison });
  } catch (err) {
    return fail(err, 'source comparison');
  }
}
