import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../providers/_lib.ts';
import { get_plugin, PluginError, run_plugin, set_plugin_state, uninstall_plugin } from '../../../../../modules/ecosystem/plugins.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const plugin = get_plugin(id, access.owner, process.env);
    if (!plugin) return reply({ success: false, message: 'plugin not found' }, 404);
    return send(req, access.session, plugin);
  } catch (err) {
    return fail(err, 'plugin read failed');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req).catch(() => ({}));
    const input = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).input ?? {} : {};
    const result = await run_plugin(id, access.owner, access.session.token, input, process.env);
    return send(req, access.session, result);
  } catch (err) {
    if (err instanceof PluginError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'plugin run failed');
  }
}

export async function PATCH(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    if (input.enabled === undefined && input.revoke === undefined) return reply({ success: false, message: 'enabled or revoke is required' }, 400);
    const plugin = set_plugin_state(id, access.owner, { enabled: input.enabled, revoke: input.revoke }, process.env);
    return send(req, access.session, plugin);
  } catch (err) {
    if (err instanceof PluginError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'plugin update failed');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, uninstall_plugin(id, access.owner, process.env));
  } catch (err) {
    if (err instanceof PluginError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'plugin uninstall failed');
  }
}
