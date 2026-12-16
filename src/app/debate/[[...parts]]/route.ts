import { NextRequest } from 'next/server';
import { debates } from '../../../modules/next/debate.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ parts?: string[] }> };
const handle = async (req: NextRequest, ctx: context) => debates(req, (await ctx.params).parts || []);
export { handle as GET, handle as POST, handle as DELETE };
