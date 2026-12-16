import { Readable } from 'node:stream';
import { NextRequest } from 'next/server';
import { allowed, get_session, reply } from '../../modules/next/http.ts';
import { parse_audio, providers, transcribe } from '../../modules/audio/transcriber.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const active = new Set<string>();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!req.body || !req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) return reply({ ok: false, error: 'multipart required' }, 400);
  if (active.size >= 4 || active.has(session.token)) return reply({ ok: false, error: 'transcriber busy' }, 429);
  active.add(session.token);
  try {
    let input;
    try { input = await parse_audio(Object.fromEntries(req.headers), Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0])); }
    catch { return reply({ ok: false, error: 'invalid upload' }, 400); }
    const provider = providers.safeParse(input.provider || process.env.TRANSCRIPTION_PROVIDER || 'openai');
    if (!provider.success) return reply({ ok: false, error: 'invalid provider' }, 400);
    const result = await transcribe(input.file, provider.data);
    return reply({ ok: true, transcription: result.text, provider: result.provider, ...('confidence' in result && result.confidence != null ? { confidence: result.confidence } : {}) });
  } catch { return reply({ ok: false, error: 'transcription failed' }, 502); }
  finally { active.delete(session.token); }
}
