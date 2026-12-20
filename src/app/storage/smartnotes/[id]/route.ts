import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import { delete_notes, get_notes } from '../../../../modules/study/smartnotes.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req), filename = (await ctx.params).id;
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const id = filename.endsWith('.pdf') ? filename.slice(0, -4) : '';
  if (!z.uuid().safeParse(id).success) return reply({ error: 'not found' }, 404);
  const pdf = get_notes(session.token, id);
  return pdf ? new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="notes.pdf"', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } }) : reply({ error: 'not found' }, 404);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req), filename = (await ctx.params).id;
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const id = filename.endsWith('.pdf') ? filename.slice(0, -4) : '';
  if (!z.uuid().safeParse(id).success || !delete_notes(session.token, id)) return reply({ error: 'not found' }, 404);
  return reply({ ok: true });
}
