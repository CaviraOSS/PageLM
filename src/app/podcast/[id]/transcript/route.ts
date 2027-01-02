import { NextRequest } from 'next/server';
import { z } from 'zod';
import { podcast_transcript, type TranscriptFormat } from '../../../../modules/audio/podcast_expansion.ts';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const formats: TranscriptFormat[] = ['srt', 'vtt', 'txt', 'json'];

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return reply({ ok: false, error: 'not found' }, 404);
  const requested = req.nextUrl.searchParams.get('format') || 'srt';
  const format = (formats as string[]).includes(requested) ? requested as TranscriptFormat : 'srt';
  try {
    const result = await podcast_transcript(session.token, id, format);
    if (!result) return reply({ ok: false, error: 'not found' }, 404);
    return new Response(result.body, {
      headers: {
        'content-type': result.mime,
        'content-disposition': `attachment; filename="${result.filename}"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return reply({ ok: false, error: 'transcript failed' }, 502);
  }
}
