import { NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import { owner_key } from '../../../../modules/db/sqlite.ts';
import { ARTIFACT_KINDS, WorkspaceError, parse_if_match_revision, type ArtifactKind } from '../../../../modules/workspace/contracts.ts';

export const fail = (err: unknown, fallback = 'request failed'): Response => {
  if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
  if (err instanceof ZodError) return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400);
  console.error('artifact request failed', err);
  return reply({ ok: false, code: 'internal', error: fallback }, 500);
};

export const guard = async (req: NextRequest, handler: (token: string, owner: string) => Promise<Response> | Response): Promise<Response> => {
  if (!allowed(req)) return reply({ ok: false, code: 'forbidden', error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
  try { return await handler(session.token, owner_key(session.token)); }
  catch (err) { return fail(err); }
};

export const read_json = async (req: NextRequest): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) throw new Error('invalid body');
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 512 * 1024) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

export const valid_kind = (raw: string | null | undefined): ArtifactKind | null | false => {
  if (raw === null || raw === undefined || raw === '') return null;
  return ARTIFACT_KINDS.includes(raw as ArtifactKind) ? raw as ArtifactKind : false;
};

export const revision_header = (raw: string | null): number | null | false => {
  if (raw === null || !raw.trim()) return null;
  const parsed = parse_if_match_revision(raw);
  return parsed === null ? false : parsed;
};
