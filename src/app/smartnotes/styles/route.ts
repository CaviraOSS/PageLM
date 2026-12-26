import { NextRequest } from 'next/server';
import { allowed, get_session, reply } from '../../../modules/next/http.ts';
import { notes_styles_payload } from '../../../modules/study/notes_styles.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  return reply(notes_styles_payload());
}
