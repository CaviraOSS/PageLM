import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  accept_planner_proposal,
  connected_loop_overview,
  get_connected_loop_run,
  reject_planner_proposal,
  run_connected_loop,
} from '../../../../../modules/studios-suite/connected-loop.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const runId = req.nextUrl.searchParams.get('runId');
    if (runId) {
      const run = get_connected_loop_run(access.session.token, runId);
      return run ? send(req, access.session, { ok: true, run }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
    }
    return send(req, access.session, { ok: true, ...connected_loop_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'connected loop');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = (await read_body(req)) as Record<string, unknown>;
    const action = body && typeof body === 'object' ? body.action : undefined;
    if (action === 'run') {
      const run = run_connected_loop(access.session.token, { notebookId: body.notebookId });
      return send(req, access.session, { ok: true, run }, 201);
    }
    if (action === 'accept-plan') {
      const result = accept_planner_proposal(access.session.token, body);
      return send(req, access.session, { ok: true, ...result });
    }
    if (action === 'reject-plan') {
      const proposal = reject_planner_proposal(access.session.token, body);
      return send(req, access.session, { ok: true, proposal });
    }
    return send(req, access.session, { ok: false, error: 'unsupported action' }, 400);
  } catch (err) {
    return fail(err, 'connected loop');
  }
}
