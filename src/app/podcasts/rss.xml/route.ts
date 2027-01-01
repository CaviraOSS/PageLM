import { NextRequest } from 'next/server';
import { podcast_rss } from '../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, reply } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
  const origin = configured ? configured.origin : req.nextUrl.origin;
  try {
    const body = podcast_rss(session.token, origin);
    return new Response(body, {
      headers: {
        'content-type': 'application/rss+xml; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return reply({ ok: false, error: 'feed unavailable' }, 502);
  }
}
