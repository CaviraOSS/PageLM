import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../providers/_lib.ts';
import { list_mcp_servers, McpError, register_mcp_server } from '../../../../modules/ecosystem/mcp.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { servers: list_mcp_servers(access.owner, process.env), generated_at: Date.now() });
  } catch (err) {
    return fail(err, 'MCP server list failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const server = register_mcp_server(access.owner, body as Record<string, unknown>, process.env);
    return send(req, access.session, server, 201);
  } catch (err) {
    if (err instanceof McpError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'MCP server registration failed');
  }
}
