import { NextRequest } from 'next/server';
import { sessions } from '../../../modules/next/planner.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ parts?: string[] }> };
export const POST = async (req: NextRequest, ctx: context) => sessions(req, (await ctx.params).parts || []);
