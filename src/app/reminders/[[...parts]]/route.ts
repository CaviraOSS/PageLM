import { NextRequest } from 'next/server';
import { reminders } from '../../../modules/next/planner.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(req: NextRequest, ctx: { params: Promise<{ parts?: string[] }> }) {
  return reminders(req, (await ctx.params).parts || []);
}
