import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import { delete_math_run, get_math_run, math_overview, run_math } from '../../../../../modules/studios-suite/math-lab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const run = get_math_run(access.session.token, id);
      return run ? send(req, access.session, { ok: true, run }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
    }
    return send(req, access.session, { ok: true, ...math_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'math lab');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_body(req);
    const run = await run_math(access.session.token, body);
    return send(req, access.session, { ok: true, run }, 201);
  } catch (err) {
    return fail(err, 'math lab');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_math_run(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
  } catch (err) {
    return fail(err, 'math lab');
  }
}
