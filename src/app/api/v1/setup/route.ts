import { NextRequest } from 'next/server';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';
import { ModelError } from '../../../../providers/llm/state.ts';
import { save_setup, setup_providers, setup_required } from '../../../../providers/llm/setup.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failure = (err: unknown) => {
  if (err instanceof ModelError) return reply({ success: false, message: err.message }, err.status);
  if (err instanceof Error && /invalid model url|model credentials missing|invalid api key|invalid base url|base url is not configurable|invalid model name|unsupported model provider/.test(err.message)) {
    return reply({ success: false, message: err.message }, 400);
  }
  return reply({ success: false, message: err instanceof Error ? err.message : 'invalid setup request' }, 400);
};

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    return reply({ success: true, setupRequired: setup_required(process.env), providers: setup_providers(process.env) });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const body = await read_body(req) as Record<string, unknown>;
    return reply({ success: true, ...save_setup(body || {}, process.env) });
  } catch (err) {
    return failure(err);
  }
}
