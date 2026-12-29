import { NextRequest } from 'next/server';
import { save_tts_settings, TtsSettingsError, tts_settings } from '../../../../modules/audio/tts_settings.ts';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';

import { audio_catalog, is_audio_provider } from '../../../../modules/audio/catalog.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  return reply({ success: true, data: tts_settings(process.env) });
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ success: false, message: 'invalid request' }, 400); }
  try {
    const input = body && typeof body === 'object' ? body as { provider?: unknown; values?: unknown; activate?: unknown; transcription?: unknown; discover?: unknown } : {};
    if (input.discover === true) {
      const provider = input.provider === 'eleven' ? 'elevenlabs' : input.provider;
      if (typeof provider !== 'string' || !is_audio_provider(provider)) throw new TtsSettingsError('unsupported audio provider');
      const values = input.values && typeof input.values === 'object' ? input.values as Record<string, unknown> : {};
      const candidate = { ...process.env };
      // Only accept the relevant credential, never a browser-supplied endpoint.
      const key = provider === 'gradium' ? 'GRADIUM_API_KEY' : 'ELEVEN_API_KEY';
      const value = values[key];
      if (typeof value === 'string' && value.trim()) {
        if (value.length > 1000 || /[\x00-\x1f\x7f]/.test(value)) throw new TtsSettingsError('invalid API key');
        candidate[key] = value.trim();
        if(provider==='elevenlabs') candidate.ELEVENLABS_API_KEY=candidate[key];
      }
      return reply({ success: true, data: await audio_catalog(provider, candidate, { voices: true, signal: req.signal }) });
    }
    return reply({ success: true, data: save_tts_settings(input) });
  } catch (err) {
    if (err instanceof TtsSettingsError) return reply({ success: false, message: err.message }, 400);
    console.error('failed to save speech provider', err);
    return reply({ success: false, message: 'failed to save speech provider' }, 500);
  }
}
