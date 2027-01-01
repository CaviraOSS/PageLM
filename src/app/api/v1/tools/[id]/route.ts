import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../providers/_lib.ts';
import { delete_tool, get_tool, invoke_tool, set_tool_enabled, ToolError } from '../../../../../modules/ecosystem/tools.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const tool = get_tool(id, access.owner, process.env);
    if (!tool) return reply({ success: false, message: 'custom tool not found' }, 404);
    return send(req, access.session, tool);
  } catch (err) {
    return fail(err, 'tool read failed');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req).catch(() => ({}));
    const input = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).input ?? body : body;
    const result = await invoke_tool(id, access.owner, input, process.env);
    return send(req, access.session, result);
  } catch (err) {
    if (err instanceof ToolError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'tool invocation failed');
  }
}

export async function PATCH(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof (body as Record<string, unknown>).enabled !== 'boolean') {
      return reply({ success: false, message: 'enabled is required' }, 400);
    }
    const tool = set_tool_enabled(id, access.owner, Boolean((body as Record<string, unknown>).enabled), process.env);
    return send(req, access.session, tool);
  } catch (err) {
    if (err instanceof ToolError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'tool update failed');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, delete_tool(id, access.owner, process.env));
  } catch (err) {
    if (err instanceof ToolError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'tool delete failed');
  }
}
