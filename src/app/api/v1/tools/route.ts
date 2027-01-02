import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../providers/_lib.ts';
import { create_tool, list_tools, ToolError } from '../../../../modules/ecosystem/tools.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { ...list_tools(access.owner, process.env), generated_at: Date.now() });
  } catch (err) {
    return fail(err, 'tool list failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const tool = create_tool(access.owner, body as Record<string, unknown>, process.env);
    return send(req, access.session, tool, 201);
  } catch (err) {
    if (err instanceof ToolError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'tool creation failed');
  }
}
