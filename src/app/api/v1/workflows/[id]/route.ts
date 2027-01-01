import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../providers/_lib.ts';
import { delete_workflow, get_workflow, update_workflow, WorkflowError } from '../../../../../modules/ecosystem/workflows.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const workflow = get_workflow(id, access.owner, process.env);
    if (!workflow) return reply({ success: false, message: 'workflow not found' }, 404);
    return send(req, access.session, workflow);
  } catch (err) {
    return fail(err, 'workflow read failed');
  }
}

export async function PUT(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const workflow = update_workflow(id, access.owner, body as Record<string, unknown>, process.env);
    return send(req, access.session, workflow);
  } catch (err) {
    if (err instanceof WorkflowError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'workflow update failed');
  }
}

export async function PATCH(req: NextRequest, ctx: context) {
  return PUT(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, delete_workflow(id, access.owner, process.env));
  } catch (err) {
    if (err instanceof WorkflowError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'workflow delete failed');
  }
}
