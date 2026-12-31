import { NextRequest } from 'next/server';
import { z } from 'zod';
import { delete_chat, get_chat, list_chats } from '../../../modules/next/chat.ts';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';
import { realtime_jobs } from '../../../modules/realtime/jobs.ts';
import { setup_required } from '../../../modules/llm/setup.ts';
import { is_uuid } from '../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const cursor = req.nextUrl.searchParams.get('before');
  if (cursor !== null && (!id.length || !/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) return reply({ error: 'invalid cursor' }, 400);
  const notebookId = req.nextUrl.searchParams.get('notebookId');
  if (notebookId !== null && notebookId !== '' && (id.length || !is_uuid(notebookId))) {
    return reply({ ok: false, code: 'bad_request', error: 'invalid notebookId' }, 400);
  }
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  // Check the job first: a completed job has already saved its answer before it becomes inactive.
  let job = id.length && cursor === null ? (jobs ||= realtime_jobs()).active_chat(session.token, id[0]) : null;
  let data = id.length ? get_chat(session.token, id[0], cursor === null ? undefined : Number(cursor)) : null;
  if (data && id.length && cursor === null) {
    const current = jobs?.active_chat(session.token, id[0]);
    if (current && current !== job) { job = current; data = get_chat(session.token, id[0]); }
  }
  let res;
  if (id.length) {
    res = data
      ? reply({ ok: true, ...data, ...(job ? { stream: `/ws/chat?chatId=${id[0]}&jobId=${job}` } : {}) })
      : reply({ error: 'not found' }, 404);
  } else if (notebookId) {
    const chats = list_chats(session.token, { notebookId });
    res = chats
      ? reply({ ok: true, chats, notebookId, setupRequired: setup_required(process.env) })
      : reply({ ok: false, code: 'not_found', error: 'notebook not found' }, 404);
  } else {
    res = reply({ ok: true, chats: list_chats(session.token), setupRequired: setup_required(process.env) });
  }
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
