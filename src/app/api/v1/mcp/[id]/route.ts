import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../providers/_lib.ts';
import { delete_mcp_server, discover_mcp_server, get_mcp_server, invoke_mcp_tool, McpError, set_mcp_enabled } from '../../../../../modules/ecosystem/mcp.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const server = get_mcp_server(id, access.owner, process.env);
    if (!server) return reply({ success: false, message: 'MCP server not found' }, 404);
    return send(req, access.session, server);
  } catch (err) {
    if (err instanceof McpError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'MCP server read failed');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    const action = String(input.action || '');
    if (action === 'discover') {
      const result = await discover_mcp_server(id, access.owner, process.env);
      return send(req, access.session, result);
    }
    if (action === 'invoke') {
      const result = await invoke_mcp_tool(id, access.owner, input.tool, input.arguments, process.env);
      return send(req, access.session, result);
    }
    return reply({ success: false, message: 'action must be discover or invoke' }, 400);
  } catch (err) {
    if (err instanceof McpError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'MCP server action failed');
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
    const server = set_mcp_enabled(id, access.owner, Boolean((body as Record<string, unknown>).enabled), process.env);
    return send(req, access.session, server);
  } catch (err) {
    if (err instanceof McpError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'MCP server update failed');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, delete_mcp_server(id, access.owner, process.env));
  } catch (err) {
    if (err instanceof McpError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'MCP server delete failed');
  }
}
