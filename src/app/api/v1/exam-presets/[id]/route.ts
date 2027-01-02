import { NextRequest } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../../../../modules/next/http.ts';
import { load_exam_presets, public_summary, record_id } from '../../../../../modules/study/exam-presets.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const { id } = await ctx.params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return reply({ ok: false, error: 'invalid_preset' }, 400);
  const catalog = await load_exam_presets();
  const entry = catalog.presets.find(item => record_id(item.record) === id);
  return entry
    ? set_session(reply({ ok: true, preset: public_summary(entry) }), req, session)
    : reply({ ok: false, error: 'preset not found', message: 'This preset is no longer available.' }, 404);
}
