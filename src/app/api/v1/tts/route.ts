import { NextRequest } from 'next/server';
import { save_tts_settings, TtsSettingsError, tts_settings } from '../../../../modules/audio/tts_settings.ts';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';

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
    const input = body && typeof body === 'object' ? body as { provider?: unknown; values?: unknown } : {};
    return reply({ success: true, data: save_tts_settings(input) });
  } catch (err) {
    if (err instanceof TtsSettingsError) return reply({ success: false, message: err.message }, 400);
    console.error('failed to save speech provider', err);
    return reply({ success: false, message: 'failed to save speech provider' }, 500);
  }
}
