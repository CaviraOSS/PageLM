import { NextRequest } from 'next/server';
import { export_viva_report } from '../../../../../../modules/studios-visual/viva.ts';
import { fail, file_response, read_session } from '../../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const format = req.nextUrl.searchParams.get('format') === 'html' ? 'html' : 'md';
    const exported = export_viva_report(access.session.token, id, format);
    return file_response(req, access.session, exported);
  } catch (err) {
    return fail(err, 'viva export');
  }
}
