import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../../providers/_lib.ts';
import { list_workflow_runs, run_workflow, WorkflowError } from '../../../../../../modules/ecosystem/workflows.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, { runs: list_workflow_runs(id, access.owner, process.env), generated_at: Date.now() });
  } catch (err) {
    return fail(err, 'workflow runs failed');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req).catch(() => ({}));
    const input = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).input ?? {} : {};
    const run = await run_workflow(id, access.owner, access.session.token, input, process.env, req.signal);
    return send(req, access.session, run);
  } catch (err) {
    if (err instanceof WorkflowError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'workflow run failed');
  }
}
