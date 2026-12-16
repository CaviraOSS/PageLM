import { NextRequest } from 'next/server';
import { allowed, reply } from '../../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  return reply({ success: false, message: 'key access unavailable' }, 403);
}
