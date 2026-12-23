import { NextRequest } from 'next/server';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';
import { ModelError, list_models, provider_summaries, select_model } from '../../../../providers/llm/models.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failure = (err: unknown) => {
  if (err instanceof ModelError) return reply({ success: false, message: err.message }, err.status);
  if (err instanceof Error && /invalid model url|model credentials missing/.test(err.message)) {
    return reply({ success: false, message: err.message }, 400);
  }
  console.error('model discovery failed', err);
  return reply({ success: false, message: 'model discovery failed' }, 500);
};

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const provider = req.nextUrl.searchParams.get('provider');
    if (provider) return reply({ success: true, data: await list_models(provider, process.env) });
    return reply({ success: true, data: provider_summaries(process.env) });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const body = await read_body(req) as { provider?: unknown; model?: unknown };
    if (!body || typeof body !== 'object' || typeof body.provider !== 'string') {
      return reply({ success: false, message: 'provider is required' }, 400);
    }
    return reply({ success: true, data: select_model(body.provider, body.model, process.env) });
  } catch (err) {
    return failure(err);
  }
}
