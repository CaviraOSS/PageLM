import { NextRequest } from 'next/server';
import { allowed, read_body, reply } from '../../../../../modules/next/http.ts';
import { ModelError, add_manual_model, remove_manual_model } from '../../../../../providers/llm/models.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failure = (err: unknown) => {
  if (err instanceof ModelError) return reply({ success: false, message: err.message }, err.status);
  if (err instanceof Error && /invalid body|body too large/.test(err.message)) {
    return reply({ success: false, message: err.message }, 400);
  }
  console.error('manual model failed', err);
  return reply({ success: false, message: 'manual model update failed' }, 500);
};

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const body = await read_body(req) as { provider?: unknown; model?: unknown };
    if (!body || typeof body !== 'object' || typeof body.provider !== 'string') {
      return reply({ success: false, message: 'provider is required' }, 400);
    }
    return reply({ success: true, data: { provider: body.provider, models: add_manual_model(body.provider, body.model) } });
  } catch (err) {
    return failure(err);
  }
}

export async function DELETE(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const provider = req.nextUrl.searchParams.get('provider') || '';
    const model = req.nextUrl.searchParams.get('model') || '';
    return reply({ success: true, data: { provider, models: remove_manual_model(provider, model) } });
  } catch (err) {
    return failure(err);
  }
}
