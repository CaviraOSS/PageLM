import { NextRequest } from 'next/server';
import { z } from 'zod';
import { delete_chat, get_chat, list_chats } from '../../../modules/next/chat.ts';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';
import { realtime_jobs } from '../../../modules/realtime/jobs.ts';
import { setup_required } from '../../../providers/llm/setup.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const cursor = req.nextUrl.searchParams.get('before');
  if (cursor !== null && (!id.length || !/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) return reply({ error: 'invalid cursor' }, 400);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  // Check the job first: a completed job has already saved its answer before it becomes inactive.
  let job = id.length && cursor === null ? (jobs ||= realtime_jobs()).active_chat(session.token, id[0]) : null;
  let data = id.length ? get_chat(session.token, id[0], cursor === null ? undefined : Number(cursor)) : null;
  if (data && id.length && cursor === null) {
    const current = jobs?.active_chat(session.token, id[0]);
    if (current && current !== job) { job = current; data = get_chat(session.token, id[0]); }
  }
  const res = id.length ? data ? reply({ ok: true, ...data, ...(job ? { stream: `/ws/chat?chatId=${id[0]}&jobId=${job}` } : {}) }) : reply({ error: 'not found' }, 404)
    : reply({ ok: true, chats: list_chats(session.token), setupRequired: setup_required(process.env) });
  return set_session(res, req, session);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (!z.uuid().safeParse(id[0]).success || (id.length !== 1 && !(id.length === 3 && id[1] === 'documents' && z.uuid().safeParse(id[2]).success))) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const result = delete_chat(session.token, id[0], id[2]);
  return result === 'ok' ? reply({ ok: true }) : reply({ error: result }, result === 'chat busy' ? 409 : result === 'unsafe storage mode' ? 503 : 404);
}
