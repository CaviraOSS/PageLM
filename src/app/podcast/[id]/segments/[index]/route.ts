import { NextRequest } from 'next/server';
import { z } from 'zod';
import { regenerate_podcast_segment } from '../../../../../modules/audio/podcast.ts';
import { SpeechConfigError } from '../../../../../modules/audio/podcast_speech.ts';
import { allowed, get_session, read_body, reply } from '../../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const input = z.object({
  spk: z.enum(['A', 'B']),
  md: z.string().trim().min(1).max(1600),
  emotion: z.string().trim().max(30).optional(),
}).strict();

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string; index: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id, index: rawIndex } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !/^\d{1,2}$/.test(rawIndex)) return reply({ ok: false, error: 'not found' }, 404);
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index > 39) return reply({ ok: false, error: 'not found' }, 404);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid segment' }, 400);
  try {
    const updated = await regenerate_podcast_segment(session.token, id, index, parsed.data);
    if (!updated) return reply({ ok: false, error: 'not found' }, 404);
    return reply({ ok: true, podcast: updated, revision: updated.updated });
  } catch (err) {
    if ((err as { code?: string })?.code === 'bad_request' || err instanceof SpeechConfigError) {
      return reply({ ok: false, error: err instanceof Error ? err.message : 'invalid segment' }, 400);
    }
    if (err instanceof Error && err.message === 'not found') return reply({ ok: false, error: 'not found' }, 404);
    if (err instanceof Error && err.message === 'audio too large') return reply({ ok: false, error: 'audio too large' }, 413);
    return reply({ ok: false, error: 'segment regeneration failed' }, 502);
  }
}
