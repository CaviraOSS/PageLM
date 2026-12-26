import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, read_body, reply } from '../../../../../modules/next/http.ts';
import { reset_default_rate, reset_model_rate, save_default_rate, save_model_rate, usage_summary } from '../../../../../providers/llm/usage.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const rate_fields = {
  input_per_million: z.number().finite().min(0).max(10000),
  output_per_million: z.number().finite().min(0).max(10000)
};

const pricing_input = z.union([
  z.object({ provider: z.string().trim().min(1).max(60), model: z.string().trim().min(1).max(200), ...rate_fields }).strict(),
  z.object({ default: z.literal(true), ...rate_fields }).strict(),
  z.object({ provider: z.string().trim().min(1).max(60), model: z.string().trim().min(1).max(200), reset: z.literal(true) }).strict(),
  z.object({ default: z.literal(true), reset: z.literal(true) }).strict()
]);

const failure = (err: unknown, status = 500) => {
  if (status === 400) return reply({ success: false, message: err instanceof Error && err.message ? err.message : 'invalid request' }, 400);
  console.error('pricing update failed', err);
  return reply({ success: false, message: 'pricing update failed' }, 500);
};

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    let raw: unknown;
    try { raw = await read_body(req); }
    catch (err) { return failure(err instanceof Error && /invalid body|body too large/.test(err.message) ? new Error('invalid request body') : err, 400); }
    const parsed = pricing_input.safeParse(raw);
    if (!parsed.success) return reply({ success: false, message: 'provide provider/model rates or default rates, or reset an override' }, 400);
    const input = parsed.data;
    try {
      if ('reset' in input) {
        if ('provider' in input) reset_model_rate(input.provider, input.model, process.env);
        else reset_default_rate(process.env);
      } else if ('provider' in input) {
        save_model_rate(input.provider, input.model, input.input_per_million, input.output_per_million, process.env);
      } else {
        save_default_rate(input.input_per_million, input.output_per_million, process.env);
      }
    } catch (err) {
      if (err instanceof Error && /pricing|invalid/.test(err.message)) return failure(err, 400);
      throw err;
    }
    return reply({ success: true, data: usage_summary(process.env) });
  } catch (err) {
    return failure(err);
  }
}
