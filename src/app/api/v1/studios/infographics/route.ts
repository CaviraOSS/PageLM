import { NextRequest } from 'next/server';
import {
  create_infographic,
  delete_infographic,
  get_infographic,
  infographics_overview,
  render_infographic_svg,
  update_infographic,
} from '../../../../../modules/studios-visual/infographics.ts';
import { fail, not_found, read_session, read_visual_json, send } from '../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const infographic = get_infographic(access.session.token, id);
      return infographic
        ? send(req, access.session, { ok: true, infographic, svg: render_infographic_svg(infographic) })
        : not_found('infographic not found');
    }
    return send(req, access.session, { ok: true, ...infographics_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'infographic studio');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req);
    const infographic = await create_infographic(access.session.token, body, req.signal);
    return send(req, access.session, { ok: true, infographic, svg: render_infographic_svg(infographic) }, 201);
  } catch (err) {
    return fail(err, 'infographic studio create');
  }
}

export async function PATCH(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req);
    const infographic = update_infographic(access.session.token, body);
    return send(req, access.session, { ok: true, infographic, svg: render_infographic_svg(infographic) });
  } catch (err) {
    return fail(err, 'infographic studio update');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_infographic(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : not_found('infographic not found');
  } catch (err) {
    return fail(err, 'infographic studio delete');
  }
}
