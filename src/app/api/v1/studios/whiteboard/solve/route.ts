import { NextRequest } from 'next/server';
import { solve_whiteboard_selection } from '../../../../../../modules/studios-visual/whiteboard.ts';
import { fail, read_session, read_visual_json, send } from '../../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req, 4 * 1048576);
    const result = await solve_whiteboard_selection(access.session.token, body, req.signal);
    return send(req, access.session, { ok: true, ...result });
  } catch (err) {
    return fail(err, 'whiteboard solve');
  }
}
