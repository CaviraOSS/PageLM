import { NextRequest } from 'next/server';
import { transformCanvasSelection } from '../../../../../../modules/ai/chat-canvas.ts';
import { allowed, get_session, read_body, reply } from '../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!is_uuid(id)) return reply({ ok: false, code: 'not_found', error: 'canvas not found' }, 404);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  try {
    const transformed = await transformCanvasSelection(session.token, id, body, { signal: req.signal });
    return reply({ ok: true, ...transformed });
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'canvas AI transform failed' }, 502);
  }
}
