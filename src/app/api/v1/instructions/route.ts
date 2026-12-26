import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';
import { instruction_templates, read_custom_instructions, save_custom_instructions } from '../../../../providers/llm/instructions.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const instruction_input = z.object({
  enabled: z.boolean(),
  text: z.string().max(8000)
}).strict();

const failure = (err: unknown, status = 500) => {
  if (status === 400) return reply({ success: false, message: err instanceof Error && err.message ? err.message : 'invalid request' }, 400);
  console.error('custom instructions request failed', err);
  return reply({ success: false, message: 'custom instructions request failed' }, 500);
};

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    return reply({ success: true, data: { settings: read_custom_instructions(process.env), templates: instruction_templates } });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    let raw: unknown;
    try { raw = await read_body(req); }
    catch (err) { return failure(err instanceof Error && /invalid body|body too large/.test(err.message) ? new Error('invalid request body') : err, 400); }
    const parsed = instruction_input.safeParse(raw);
    if (!parsed.success) return reply({ success: false, message: 'provide enabled (boolean) and text (up to 8000 characters)' }, 400);
    try {
      const settings = save_custom_instructions(parsed.data, process.env);
      return reply({ success: true, data: { settings, templates: instruction_templates } });
    } catch (err) {
      if (err instanceof Error && /custom instructions/.test(err.message)) return failure(err, 400);
      throw err;
    }
  } catch (err) {
    return failure(err);
  }
}
