import { NextRequest } from 'next/server';
import { slugify_filename } from '../../../../../modules/studios-visual/store.ts';
import {
  delete_whiteboard,
  get_whiteboard,
  render_whiteboard_svg,
  save_whiteboard,
  whiteboard_overview,
} from '../../../../../modules/studios-visual/whiteboard.ts';
import { fail, file_response, not_found, read_session, read_visual_json, send } from '../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    const format = req.nextUrl.searchParams.get('format');
    if (id) {
      const board = get_whiteboard(access.session.token, id);
      if (!board) return not_found('whiteboard not found');
      if (format === 'svg') {
        return file_response(req, access.session, {
          filename: slugify_filename(board.title, 'whiteboard') + '.svg',
          contentType: 'image/svg+xml; charset=utf-8',
          body: render_whiteboard_svg(board),
        });
      }
      return send(req, access.session, { ok: true, board });
    }
    return send(req, access.session, { ok: true, ...whiteboard_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'whiteboard');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req, 6 * 1048576);
    const board = save_whiteboard(access.session.token, body);
    return send(req, access.session, { ok: true, board }, 201);
  } catch (err) {
    return fail(err, 'whiteboard save');
  }
}

export async function PATCH(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_visual_json(req, 6 * 1048576);
    const board = save_whiteboard(access.session.token, body);
    return send(req, access.session, { ok: true, board });
  } catch (err) {
    return fail(err, 'whiteboard update');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_whiteboard(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : not_found('whiteboard not found');
  } catch (err) {
    return fail(err, 'whiteboard delete');
  }
}
