import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply } from '../../../../../modules/next/http.ts';
import { read_media } from '../../../../../modules/web/research.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const raw = (await ctx.params).id;
  const match = /^([0-9a-f-]{36})(?:\.(?:png|jpg|jpeg))?$/i.exec(raw);
  if (!match || !z.uuid().safeParse(match[1]).success) return reply({ error: 'not found' }, 404);
  const media = read_media(match[1]);
  if (!media) return reply({ error: 'not found' }, 404);
  return new Response(new Uint8Array(media.data), {
    headers: {
      'content-type': media.mime,
      'content-length': String(media.data.length),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable'
    }
  });
}
