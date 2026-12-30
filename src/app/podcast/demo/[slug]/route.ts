import { NextRequest } from 'next/server';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const { slug } = await context.params;
  if (!z.string().regex(/^[a-z0-9-]{1,80}$/).safeParse(slug).success) {
    return reply({ error: 'not found' }, 404);
  }
  try {
    const audio = await readFile(join(process.cwd(), 'storage', 'demo', `${slug}.mp3`));
    return new Response(new Uint8Array(audio), {
      headers: {
        'content-type': 'audio/mpeg',
        'content-disposition': 'inline; filename="podcast.mp3"',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return reply({ error: 'not found' }, 404);
  }
}
