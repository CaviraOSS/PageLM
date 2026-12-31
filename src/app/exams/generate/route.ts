import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { ExamLabError, examlab_input, generate_exam, preset_start_input, start_preset_exam } from '../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized', message: 'Your session expired. Reload and try again.' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid_request', message: 'Invalid request.' }, 400); }
  const preset = preset_start_input.safeParse(body);
  const custom = body && typeof body === 'object' && !('presetId' in body) ? examlab_input.safeParse(body) : null;
  if (!preset.success && !custom?.success) return reply({ ok: false, error: 'invalid_settings', message: 'Choose a preset or add a topic or notes material and check your exam settings.' }, 400);
  try {
    const exam = preset.success ? await start_preset_exam(session.token, preset.data) : await generate_exam(session.token, custom!.data);
    return set_session(reply({ ok: true, exam }, 201), req, session);
  } catch (err) {
    if (err instanceof ExamLabError) return reply({ ok: false, error: err.code, message: err.message }, err.status);
    throw err;
  }
}
