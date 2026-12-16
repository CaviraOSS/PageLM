import { NextRequest } from 'next/server';
import { slots } from '../../../modules/next/planner.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ parts?: string[] }> };
export const PATCH = async (req: NextRequest, ctx: context) => slots(req, (await ctx.params).parts || []);
