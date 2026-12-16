import { NextRequest } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../modules/next/http.ts';
import { load_exams, start_exams } from '../../modules/study/exams.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const exams = await load_exams();
  return set_session(reply({ ok: true, exams: exams.map(exam => ({ id: exam.id, name: exam.name, sections: exam.sections.map(part => ({ id: part.id, title: part.title, durationSec: part.durationSec, gen: { type: part.gen.type, count: part.gen.count } })) })) }), req, session);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  const exams = await load_exams();
  if (!exams.length) return reply({ ok: false, error: 'no exams found' }, 404);
  const id = start_exams(session.token, exams, true);
  return id ? reply({ ok: true, runId: id, stream: `/ws/exams?runId=${id}` }, 202) : reply({ ok: false, error: 'exam limit reached' }, 429);
}
