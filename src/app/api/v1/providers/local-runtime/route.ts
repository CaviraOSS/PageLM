import { NextRequest } from 'next/server';
import { admin_only, fail, read_json, reply } from '../_lib.ts';
import { local_runtime_status, save_local_runtime_config } from '../../../../../modules/providers/local-runtime.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    return reply({ success: true, data: await local_runtime_status(process.env) });
  } catch (err) {
    return fail(err, 'local runtime status failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const config = save_local_runtime_config(body as Record<string, unknown>, process.env);
    return reply({ success: true, data: { config, status: await local_runtime_status(process.env) } });
  } catch (err) {
    if (err instanceof Error && /invalid/.test(err.message)) return reply({ success: false, message: err.message }, 400);
    return fail(err, 'local runtime update failed');
  }
}
