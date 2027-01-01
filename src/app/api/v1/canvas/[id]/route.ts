import { NextRequest } from 'next/server';
import {
  deleteCanvasDocument,
  getCanvasDocument,
  updateCanvasDocument,
} from '../../../../../modules/ai/chat-canvas.ts';
import { allowed, get_session, read_body, reply } from '../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!is_uuid(id)) return reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
  const found = getCanvasDocument(session.token, id);
  return found
    ? reply({ ok: true, ...found })
    : reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!is_uuid(id)) return reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  try {
    const updated = updateCanvasDocument(session.token, id, body);
    return reply({ ok: true, ...updated });
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'failed to update canvas document' }, 500);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!is_uuid(id)) return reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
  const removed = deleteCanvasDocument(session.token, id);
  return removed
    ? reply({ ok: true })
    : reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
}
