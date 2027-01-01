import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { check_duplicates } from '../../../../../modules/workspace/source-intel.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid duplicate check request');
    const body = raw as { text?: unknown; sha256?: unknown; filename?: unknown; mime?: unknown };
    if (body.text !== undefined && typeof body.text !== 'string') throw new WorkspaceError('bad_request', 'text must be a string');
    if (body.sha256 !== undefined && typeof body.sha256 !== 'string') throw new WorkspaceError('bad_request', 'sha256 must be a string');
    if (typeof body.text === 'string' && body.text.length > 200000) throw new WorkspaceError('payload_too_large', 'document too large');
    if (typeof body.sha256 === 'string' && !/^[0-9a-f]{64}$/i.test(body.sha256)) throw new WorkspaceError('bad_request', 'sha256 must be 64 hex characters');
    const result = check_duplicates(access.owner, {
      text: typeof body.text === 'string' ? body.text : undefined,
      sha256: typeof body.sha256 === 'string' ? body.sha256 : undefined,
      filename: typeof body.filename === 'string' ? body.filename : undefined,
      mime: typeof body.mime === 'string' ? body.mime : null,
    });
    return send(req, access.session, { ok: true, ...result });
  } catch (err) {
    return fail(err, 'duplicate check');
  }
}
