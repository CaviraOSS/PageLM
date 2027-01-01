import { NextRequest } from 'next/server';
import {
  createCanvasDocument,
  listCanvasDocuments,
} from '../../../../modules/ai/chat-canvas.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const notebookId = req.nextUrl.searchParams.get('notebookId') ?? undefined;
  const chatId = req.nextUrl.searchParams.get('chatId') ?? undefined;
  if (notebookId && !is_uuid(notebookId)) {
    return reply({ ok: false, code: 'bad_request', error: 'invalid notebookId' }, 400);
  }
  if (chatId && !is_uuid(chatId)) {
    return reply({ ok: false, code: 'bad_request', error: 'invalid chatId' }, 400);
  }
  const documents = listCanvasDocuments(session.token, { notebookId, chatId });
  return set_session(reply({ ok: true, documents }), req, session);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  try {
    const created = createCanvasDocument(session.token, body);
    return reply({ ok: true, ...created }, 201);
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'failed to create canvas document' }, 500);
  }
}
