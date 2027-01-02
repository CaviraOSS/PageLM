import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import { import_youtube_source } from '../../../../../../modules/workspace/source-import.ts';
import { fail, read_session, send } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid YouTube import request');
    const body = raw as Record<string, unknown>;
    if (typeof body.url !== 'string' || !body.url.trim()) throw new WorkspaceError('bad_request', 'YouTube URL is required');
    if (body.notebookId !== undefined && body.notebookId !== null && body.notebookId !== '' && (typeof body.notebookId !== 'string' || !is_uuid(body.notebookId))) {
      throw new WorkspaceError('not_found', 'notebook not found');
    }
    if (body.instructions !== undefined && typeof body.instructions !== 'string') throw new WorkspaceError('bad_request', 'invalid source instructions');
    const source = await import_youtube_source(access.owner, {
      url: body.url,
      notebookId: typeof body.notebookId === 'string' ? body.notebookId : undefined,
      instructions: typeof body.instructions === 'string' ? body.instructions : undefined,
      signal: req.signal,
    });
    const { ingestWarnings = [], ...sourceData } = source;
    return send(req, access.session, { ok: true, source: { ...sourceData, ingestWarnings }, warnings: ingestWarnings }, 201);
  } catch (err) {
    return fail(err, 'YouTube import');
  }
}
