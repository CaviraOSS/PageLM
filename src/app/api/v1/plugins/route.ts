import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../providers/_lib.ts';
import { install_plugin, list_plugins, PluginError, PLUGIN_CAPABILITIES } from '../../../../modules/ecosystem/plugins.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { plugins: list_plugins(access.owner, process.env), capabilities: PLUGIN_CAPABILITIES, generated_at: Date.now() });
  } catch (err) {
    return fail(err, 'plugin list failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const plugin = install_plugin(access.owner, body as Record<string, unknown>, process.env);
    return send(req, access.session, plugin, 201);
  } catch (err) {
    if (err instanceof PluginError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'plugin install failed');
  }
}
