import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';
import { start_quiz } from '../../modules/next/quiz.ts';
import { generation_scope_schema } from '../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ topic: z.string().trim().min(1).max(4000), scope: generation_scope_schema.optional() }).strict();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'topic required' }, 400);
  const id = start_quiz(session.token, parsed.data.topic, parsed.data.scope);
  return id ? reply({ ok: true, quizId: id, stream: `/ws/quiz?quizId=${id}` }, 202) : reply({ ok: false, error: 'quiz limit reached' }, 429);
}
