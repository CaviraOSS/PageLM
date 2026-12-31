import { NextRequest } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../../../modules/next/http.ts';
import { owner_key } from '../../../../modules/db/sqlite.ts';
import { decode_list_cursor, WorkspaceError, WORKSPACE_LIMITS } from '../../../../modules/workspace/contracts.ts';

export const forbidden = () => reply({ ok: false, code: 'forbidden', error: 'forbidden' }, 403);
export const unauthorized = () => reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
export const not_found = (what = 'not found') => reply({ ok: false, code: 'not_found', error: what }, 404);

export const fail = (err: unknown, label = 'workspace request') => {
  if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
  if ((err instanceof Error && /invalid body|body too large|invalid json/i.test(err.message)) || err instanceof SyntaxError) {
    return reply({ ok: false, code: 'bad_request', error: 'invalid request body' }, 400);
  }
  console.error(`${label} failed`, err);
  return reply({ ok: false, code: 'internal_error', error: 'request failed' }, 500);
};

export const parse_limit = (raw: string | null): number => {
  if (raw === null || raw === '') return WORKSPACE_LIMITS.LIST_LIMIT_DEFAULT;
  if (!/^\d{1,3}$/.test(raw)) throw new WorkspaceError('bad_request', 'invalid limit');
  const limit = Number(raw);
  if (limit < WORKSPACE_LIMITS.LIST_LIMIT_MIN || limit > WORKSPACE_LIMITS.LIST_LIMIT_MAX) throw new WorkspaceError('bad_request', 'invalid limit');
  return limit;
};

export const parse_cursor = (raw: string | null) => {
  const cursor = decode_list_cursor(raw);
  if (cursor === false) throw new WorkspaceError('bad_request', 'invalid pagination cursor');
  return cursor;
};

// GET requests may create a session; writes require an existing one. Owner is always derived server-side.
export const read_session = (req: NextRequest, create: boolean) => {
  if (!allowed(req)) return { response: forbidden() } as const;
  const session = get_session(req, create);
  if (!session) return { response: create ? reply({ ok: false, code: 'rate_limited', error: 'session limit reached' }, 503) : unauthorized() } as const;
  return { session, owner: owner_key(session.token) } as const;
};

export const send = (req: NextRequest, session: { token: string; fresh: boolean }, data: unknown, status = 200) =>
  set_session(reply(data, status), req, session);
