import { NextRequest } from 'next/server';
import {
  create_slide_deck,
  delete_slide_deck,
  get_slide_deck,
  slides_overview,
  update_slide_deck,
} from '../../../../../modules/studios-visual/slides.ts';
import { fail, not_found, read_session, read_visual_json, send } from './_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const deck = get_slide_deck(access.session.token, id);
      return deck ? send(req, access.session, { ok: true, deck }) : not_found('slide deck not found');
    }
    return send(req, access.session, { ok: true, ...slides_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'slide studio');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req);
    const deck = await create_slide_deck(access.session.token, body, req.signal);
    return send(req, access.session, { ok: true, deck }, 201);
  } catch (err) {
    return fail(err, 'slide studio create');
  }
}

export async function PATCH(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req);
    const deck = update_slide_deck(access.session.token, body);
    return send(req, access.session, { ok: true, deck });
  } catch (err) {
    return fail(err, 'slide studio update');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_slide_deck(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : not_found('slide deck not found');
  } catch (err) {
    return fail(err, 'slide studio delete');
  }
}
