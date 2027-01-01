import { NextRequest, NextResponse } from 'next/server';
import { set_session } from '../../../../../../modules/next/http.ts';
import { synthesize_viva_speech, VIVA_PERSONAS, type VivaPersona } from '../../../../../../modules/studios-visual/viva.ts';
import { fail, read_session, read_visual_json, send } from '../../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = (await read_visual_json(req, 65536)) as { text?: unknown; persona?: unknown } | null;
    const text = typeof body?.text === 'string' ? body.text : '';
    const rawPersona = typeof body?.persona === 'string' ? body.persona : 'supportive';
    const persona: VivaPersona = (VIVA_PERSONAS as readonly string[]).includes(rawPersona)
      ? (rawPersona as VivaPersona)
      : 'supportive';
    const audio = await synthesize_viva_speech(text, persona);
    if (!audio) {
      return send(req, access.session, { ok: true, available: false });
    }
    const res = new NextResponse(new Uint8Array(audio.wav), {
      status: 200,
      headers: {
        'content-type': 'audio/wav',
        'x-speech-provider': audio.provider,
        'cache-control': 'no-store',
      },
    });
    return set_session(res, req, access.session);
  } catch (err) {
    return fail(err, 'viva speech');
  }
}
