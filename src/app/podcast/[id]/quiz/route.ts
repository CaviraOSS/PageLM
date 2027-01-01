import { NextRequest } from 'next/server';
import { z } from 'zod';
import { podcast_chapter_quiz } from '../../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const input = z.object({
  chapter: z.number().int().min(0).max(99).optional(),
  chapterIndex: z.number().int().min(0).max(99).optional(),
  turn: z.number().int().min(0).max(200).optional(),
}).strict();

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return reply({ ok: false, error: 'not found' }, 404);
  let body: unknown = {};
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid request' }, 400);
  try {
    const result = await podcast_chapter_quiz(session.token, id, {
      ...(parsed.data.chapterIndex !== undefined ? { chapterIndex: parsed.data.chapterIndex } : {}),
      ...(parsed.data.chapter !== undefined ? { chapterIndex: parsed.data.chapter } : {}),
      ...(parsed.data.turn !== undefined ? { turn: parsed.data.turn } : {}),
    }, req.signal);
    return result ? reply({ ok: true, ...result }) : reply({ ok: false, error: 'not found' }, 404);
  } catch {
    return reply({ ok: false, error: 'could not build a quiz' }, 502);
  }
}
