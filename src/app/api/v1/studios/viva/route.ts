import { NextRequest } from 'next/server';
import {
  delete_viva_session,
  get_viva_session,
  start_viva_session,
  submit_viva_turn,
  viva_overview,
} from '../../../../../modules/studios-visual/viva.ts';
import { fail, not_found, read_session, read_visual_json, send } from '../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const session = get_viva_session(access.session.token, id);
      return session ? send(req, access.session, { ok: true, session }) : not_found('viva session not found');
    }
    return send(req, access.session, { ok: true, ...viva_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'viva studio');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = (await read_visual_json(req)) as Record<string, unknown> | null;
    if (body && typeof body === 'object' && (body.action === 'turn' || typeof body.sessionId === 'string')) {
      const result = await submit_viva_turn(access.session.token, body, req.signal);
      return send(req, access.session, { ok: true, ...result });
    }
    const created = await start_viva_session(access.session.token, body, req.signal);
    return send(req, access.session, { ok: true, ...created }, 201);
  } catch (err) {
    return fail(err, 'viva studio post');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_viva_session(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : not_found('viva session not found');
  } catch (err) {
    return fail(err, 'viva studio delete');
  }
}
