import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';
import {
  accept_source_sync_changes,
  check_smartnotes_source_updates,
  get_source_sync_state,
  reject_source_sync_changes,
  reset_source_sync_baseline,
} from '../../../modules/study/smartnotes-source-sync.ts';
import { WorkspaceError } from '../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (err: unknown) => {
  if (err instanceof WorkspaceError) return reply({ ok: false, code: err.code, error: err.message }, err.status);
  if (err instanceof SyntaxError || (err instanceof Error && /invalid body|body too large|invalid request/i.test(err.message))) {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  console.error('smartnotes sync failed', err);
  return reply({ ok: false, error: 'request failed' }, 500);
};

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  try {
    const state = get_source_sync_state(session.token, req.nextUrl.searchParams.get('noteId'));
    return reply({ ok: true, ...state });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ ok: false, error: 'invalid request' }, 400);
    const record = body as Record<string, unknown>;
    const action = record.action;
    if (action === 'check') {
      const state = check_smartnotes_source_updates(session.token, { noteId: record.noteId, ...(Array.isArray(record.sourceIds) ? { sourceIds: record.sourceIds } : {}) });
      return reply({ ok: true, state });
    }
    if (action === 'accept') {
      const result = accept_source_sync_changes(session.token, record);
      return reply({ ok: true, ...result });
    }
    if (action === 'reject') {
      const proposal = reject_source_sync_changes(session.token, record);
      return reply({ ok: true, proposal });
    }
    if (action === 'baseline') {
      const result = reset_source_sync_baseline(session.token, record);
      return reply({ ok: true, ...result });
    }
    return reply({ ok: false, error: 'unsupported action' }, 400);
  } catch (err) {
    return fail(err);
  }
}
