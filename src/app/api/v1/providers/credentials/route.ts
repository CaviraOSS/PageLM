import type { NextRequest } from 'next/server';
import { admin_only, fail, read_json, reply } from '../_lib.ts';
import { credential_overview, delete_credential, import_environment_credentials, save_credential } from '../../../../../modules/providers/credentials.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    return reply({ success: true, data: credential_overview(process.env) });
  } catch (err) {
    return fail(err, 'credential overview failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    if (input.action === 'import-environment') {
      const result = import_environment_credentials(process.env);
      return reply({ success: true, data: { ...result, overview: credential_overview(process.env) } });
    }
    const result = save_credential(input, process.env);
    return reply({ success: true, data: { ...result, overview: credential_overview(process.env) } });
  } catch (err) {
    if (err instanceof Error && /api key|credential|provider|unsupported/.test(err.message)) {
      return reply({ success: false, message: err.message }, 400);
    }
    return fail(err, 'credential save failed');
  }
}

export async function DELETE(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const provider = req.nextUrl.searchParams.get('provider') || '';
    const keyName = req.nextUrl.searchParams.get('keyName') || undefined;
    const result = delete_credential(provider, keyName, process.env);
    return reply({ success: true, data: { ...result, overview: credential_overview(process.env) } });
  } catch (err) {
    if (err instanceof Error && /provider|credential/.test(err.message)) return reply({ success: false, message: err.message }, 400);
    return fail(err, 'credential delete failed');
  }
}
