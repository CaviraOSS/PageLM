import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';
import { load_exams, start_exams } from '../../modules/study/exams.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ examId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }).strict();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid exam' }, 400);
  const exam = (await load_exams()).find(exam => exam.id === parsed.data.examId);
  if (!exam) return reply({ ok: false, error: 'exam not found' }, 404);
  const id = start_exams(session.token, [exam], false);
  return id ? reply({ ok: true, runId: id, stream: `/ws/exams?runId=${id}` }, 202) : reply({ ok: false, error: 'exam limit reached' }, 429);
}
