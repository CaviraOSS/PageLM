import type { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { delete_syllabus, get_profile, save_syllabus } from '../../../modules/ai/learning.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const profile = get_profile(session.token);
  return set_session(reply({ ok: true, syllabus: profile.intelligence.syllabus, coverage: profile.intelligence.coverage }), req, session);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid body' }, 400); }
  try {
    const result = save_syllabus(session.token, body);
    const profile = get_profile(session.token);
    return reply({ ok: true, ...result, coverage: profile.intelligence.coverage, dailySession: profile.intelligence.dailySession, readiness: profile.intelligence.readiness });
  } catch {
    return reply({ ok: false, error: 'invalid syllabus' }, 400);
  }
}

export async function DELETE(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let topic: unknown = req.nextUrl.searchParams.get('topic');
  if (!topic) {
    try {
      const body = await read_body(req);
      topic = body && typeof body === 'object' && !Array.isArray(body) ? (body as { topic?: unknown }).topic : null;
    } catch { return reply({ ok: false, error: 'invalid body' }, 400); }
  }
  try {
    const result = delete_syllabus(session.token, topic);
    const profile = get_profile(session.token);
    return reply({ ok: true, ...result, coverage: profile.intelligence.coverage, dailySession: profile.intelligence.dailySession, readiness: profile.intelligence.readiness });
  } catch {
    return reply({ ok: false, error: 'invalid syllabus topic' }, 400);
  }
}
