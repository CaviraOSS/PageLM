import { NextRequest } from 'next/server';
import { tasks } from '../../../modules/next/planner.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ parts?: string[] }> };
const handle = async (req: NextRequest, ctx: context) => tasks(req, (await ctx.params).parts || []);
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
