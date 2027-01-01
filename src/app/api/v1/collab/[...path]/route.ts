import type { NextRequest } from 'next/server';
import { handle_collab } from '../../../../../modules/collab/api.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ path: string[] }> };

export async function GET(req: NextRequest, ctx: context) {
  const { path } = await ctx.params;
  return handle_collab(req, path || []);
}

export async function POST(req: NextRequest, ctx: context) {
  const { path } = await ctx.params;
  return handle_collab(req, path || []);
}

export async function PATCH(req: NextRequest, ctx: context) {
  const { path } = await ctx.params;
  return handle_collab(req, path || []);
}

export async function PUT(req: NextRequest, ctx: context) {
  const { path } = await ctx.params;
  return handle_collab(req, path || []);
}

export async function DELETE(req: NextRequest, ctx: context) {
  const { path } = await ctx.params;
  return handle_collab(req, path || []);
}
