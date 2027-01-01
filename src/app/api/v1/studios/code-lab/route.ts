import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  code_lab_overview,
  code_walkthrough,
  create_code_exercise,
  delete_code_exercise,
  get_code_exercise,
  list_code_attempts,
  record_code_attempt,
} from '../../../../../modules/studios-suite/code-lab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const exerciseId = req.nextUrl.searchParams.get('exerciseId');
    if (exerciseId) {
      const exercise = get_code_exercise(access.session.token, exerciseId);
      if (!exercise) return send(req, access.session, { ok: false, error: 'not found' }, 404);
      return send(req, access.session, { ok: true, exercise, attempts: list_code_attempts(access.session.token, 20, exerciseId) });
    }
    return send(req, access.session, { ok: true, ...code_lab_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'code lab');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = (await read_body(req)) as Record<string, unknown>;
    const action = typeof body === 'object' && body ? body.action : undefined;
    if (action === 'create') {
      const exercise = await create_code_exercise(access.session.token, body);
      return send(req, access.session, { ok: true, exercise }, 201);
    }
    if (action === 'attempt') {
      const attempt = record_code_attempt(access.session.token, body);
      return send(req, access.session, { ok: true, attempt }, 201);
    }
    if (action === 'walkthrough') {
      const result = await code_walkthrough(access.session.token, body);
      return send(req, access.session, { ok: true, ...result });
    }
    return send(req, access.session, { ok: false, error: 'unsupported action' }, 400);
  } catch (err) {
    return fail(err, 'code lab');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_code_exercise(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
  } catch (err) {
    return fail(err, 'code lab');
  }
}
