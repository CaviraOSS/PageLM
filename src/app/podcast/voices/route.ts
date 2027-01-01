import { NextRequest } from 'next/server';
import { speech_catalog } from '../../../modules/audio/podcast_speech.ts';
import { allowed, get_session, reply } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const discover = req.nextUrl.searchParams.get('discover') === '1';
  try {
    const catalog = await speech_catalog(process.env, { discover, signal: req.signal });
    return reply({ ok: true, ...catalog });
  } catch {
    return reply({ ok: false, error: 'could not load speech providers' }, 502);
  }
}
