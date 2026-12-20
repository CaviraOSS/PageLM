import { Readable } from 'node:stream';
import { NextRequest } from 'next/server';
import { allowed, get_session, reply } from '../../modules/next/http.ts';
import { realtime_jobs } from '../../modules/realtime/jobs.ts';
import { parse_audio, providers, transcribe } from '../../modules/audio/transcriber.ts';
import { transcript_study } from '../../modules/audio/study.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!req.body || !req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) return reply({ ok: false, error: 'multipart required' }, 400);
  const queue = jobs ||= realtime_jobs(), job = queue.create(session.token, 'transcriber');
  if (!job) return reply({ ok: false, error: 'transcriber busy' }, 429);
  try {
    let input;
    try { input = await parse_audio(Object.fromEntries(req.headers), Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0])); }
    catch { return reply({ ok: false, error: 'invalid upload' }, 400); }
    const provider = providers.safeParse(input.provider || process.env.TRANSCRIPTION_PROVIDER || 'openai');
    if (!provider.success) return reply({ ok: false, error: 'invalid provider' }, 400);
    const result = await transcribe(input.file, provider.data, req.signal);
    let study: { studyMaterials?: unknown; studyMaterialsTruncated?: boolean; studyMaterialsError?: string } = {};
    if (result.text.length > 50 && !req.signal.aborted) {
      try { study = await transcript_study(result.text, req.signal); }
      catch { study = { studyMaterialsError: 'unavailable' }; }
    }
    return reply({ ok: true, transcription: result.text, provider: result.provider, ...('confidence' in result && result.confidence != null ? { confidence: result.confidence } : {}), ...study });
  } catch (err) {
    if (err instanceof Error && ['google audio exceeds 60 seconds', 'invalid google audio'].includes(err.message)) return reply({ ok: false, error: err.message }, 400);
    return reply({ ok: false, error: 'transcription failed' }, 502);
  }
  finally { queue.finish(job); }
}
