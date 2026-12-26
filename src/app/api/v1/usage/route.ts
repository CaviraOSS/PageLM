import { NextRequest } from 'next/server';
import { allowed, reply } from '../../../../modules/next/http.ts';
import { usage_summary } from '../../../../providers/llm/usage.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    return reply({ success: true, data: usage_summary(process.env) });
  } catch (err) {
    console.error('usage summary failed', err);
    return reply({ success: false, message: 'usage summary failed' }, 500);
  }
}
