import { NextRequest } from 'next/server';
import { ocr_capabilities } from '../../../../../modules/documents/ocr.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { ok: true, capabilities: ocr_capabilities() });
  } catch (err) {
    return fail(err, 'ocr capabilities');
  }
}
