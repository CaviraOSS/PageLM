import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  align_podcast_words,
  podcast_audio,
  podcast_record,
  save_podcast_timings,
} from '../../../../modules/audio/podcast.ts';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import {
  gradium_transcribe,
  type gradium_stt_word,
} from '../../../../providers/gradium/transcribe.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return reply({ error: 'not found' }, 404);
  const record = podcast_record(session.token, id);
  const audio = podcast_audio(session.token, id);
  if (!record || !audio) return reply({ error: 'not found' }, 404);
  const existing = record.script.wordTimings;
  if (Array.isArray(existing) && existing.length) {
    return reply({ ok: true, starts: record.script.starts, wordTimings: existing });
  }
  if (!process.env.GRADIUM_API_KEY?.trim()) {
    return reply({ error: 'gradium not configured' }, 409);
  }
  try {
    const events: gradium_stt_word[] = [];
    await gradium_transcribe(
      Buffer.from(audio),
      AbortSignal.timeout(120000),
      process.env,
      fetch,
      undefined,
      word => events.push(word),
    );
    const timings = align_podcast_words(record.script.segments as { spk: 'A' | 'B'; md: string }[], events);
    if (!timings) return reply({ error: 'alignment failed' }, 422);
    save_podcast_timings(session.token, id, timings.starts, timings.wordTimings);
    return reply({ ok: true, starts: timings.starts, wordTimings: timings.wordTimings });
  } catch {
    return reply({ error: 'timing failed' }, 502);
  }
}
