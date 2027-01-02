import { NextRequest } from 'next/server';
import { admin_only, fail, read_json, reply } from '../_lib.ts';
import { ping_all_providers, ping_provider, provider_health_snapshot, reset_provider_health } from '../../../../../modules/providers/health.ts';
import { provider_has } from '../../../../../modules/llm/registry.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    return reply({ success: true, data: provider_health_snapshot(process.env) });
  } catch (err) {
    return fail(err, 'provider health snapshot failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    let body: Record<string, unknown> = {};
    if (req.headers.get('content-length') !== '0') {
      const raw = await read_json(req).catch(() => ({}));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) body = raw as Record<string, unknown>;
    }
    if (typeof body.provider === 'string' && body.provider.trim()) {
      const provider = body.provider.trim();
      if (!provider_has(provider)) return reply({ success: false, message: 'unsupported model provider' }, 400);
      const result = await ping_provider(provider, process.env, req.signal);
      return reply({ success: true, data: { checked_at: Date.now(), results: [result] } });
    }
    const result = await ping_all_providers(process.env, req.signal);
    return reply({ success: true, data: result });
  } catch (err) {
    return fail(err, 'provider health check failed');
  }
}

export async function DELETE(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const provider = req.nextUrl.searchParams.get('provider') || undefined;
    return reply({ success: true, data: reset_provider_health(provider, process.env) });
  } catch (err) {
    return fail(err, 'provider health reset failed');
  }
}
