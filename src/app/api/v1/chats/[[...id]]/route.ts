import { NextRequest } from 'next/server';
import { z } from 'zod';
import { api_chat_store } from '../../../../../modules/db/sqlite.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type context = { params: Promise<{ id?: string[] }> };
const input = z.object({ name: z.string().trim().min(1).max(500).optional() }).strict();
let store: ReturnType<typeof api_chat_store> | undefined;
const chats = () => store ||= api_chat_store();

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1) return reply({ success: false, message: 'chat not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ success: false, message: 'session limit reached' }, 503);
  const data = id.length ? chats().get(session.token, id[0]) : chats().list(session.token);
  const res = data === null ? reply({ success: false, message: 'chat not found' }, 404) : reply({ success: true, data });
  return set_session(res, req, session);
}

export async function POST(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ success: false, message: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ success: false, message: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ success: false, message: 'invalid chat' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ success: false, message: 'invalid chat' }, 400);
  return reply({ success: true, data: chats().create(session.token, parsed.data.name) });
}
