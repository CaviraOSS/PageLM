import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply } from '../../modules/next_http.ts';
import { realtime_available, start_quiz } from '../../modules/next_quiz.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ topic: z.string().trim().min(1).max(4000) });

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'session required' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid body' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'topic required' }, 400);
  if (!realtime_available()) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  const id = start_quiz(session.token, parsed.data.topic);
  return id ? reply({ ok: true, quizId: id, stream: `/ws/quiz?quizId=${id}` }, 202) : reply({ ok: false, error: 'quiz limit reached' }, 429);
}
