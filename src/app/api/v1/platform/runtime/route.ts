import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  normalizeClientMemorySnapshot,
  platformSupportMatrix,
  serverRuntimeSnapshot,
} from '../../../../../modules/platform/telemetry.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, {
      success: true,
      generatedAt: Date.now(),
      server: serverRuntimeSnapshot(),
      targets: platformSupportMatrix(),
      platformStackVersion: '1.0.0',
      nativeShell: {
        runtime: 'tauri-2',
        deepLinkScheme: 'pagelm',
        allowedExternalSchemes: ['https', 'mailto'],
      },
    });
  } catch (err) {
    return fail(err, 'platform runtime');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const body = (await read_body(req)) as Record<string, unknown>;
    const clientInput = body && typeof body === 'object' ? body.client : undefined;
    const client = normalizeClientMemorySnapshot(clientInput);
    return send(req, access.session, {
      accepted: true,
      receivedAt: Date.now(),
      client,
      server: serverRuntimeSnapshot(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('invalid client memory snapshot')) {
      return send(req, access.session, { ok: false, error: err.message }, 400);
    }
    return fail(err, 'platform telemetry');
  }
}
