import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../providers/_lib.ts';
import { create_workflow, list_workflows, workflow_templates, WorkflowError } from '../../../../modules/ecosystem/workflows.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { workflows: list_workflows(access.owner, process.env), templates: workflow_templates(), generated_at: Date.now() });
  } catch (err) {
    return fail(err, 'workflow list failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = { ...(body as Record<string, unknown>) };
    if (typeof input.template_id === 'string' && !input.nodes) {
      const template = workflow_templates().find(item => item.id === input.template_id);
      if (!template) return reply({ success: false, message: 'workflow template not found' }, 404);
      input.name = input.name ?? template.name;
      input.description = input.description ?? template.description;
      input.nodes = template.nodes;
      input.edges = template.edges;
    }
    const workflow = create_workflow(access.owner, input, process.env);
    return send(req, access.session, workflow, 201);
  } catch (err) {
    if (err instanceof WorkflowError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'workflow creation failed');
  }
}
