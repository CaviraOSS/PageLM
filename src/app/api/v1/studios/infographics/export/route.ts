import { NextRequest } from 'next/server';
import { export_infographic } from '../../../../../../modules/studios-visual/infographics.ts';
import { fail, file_response, read_session } from '../../slides/_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const format = req.nextUrl.searchParams.get('format') === 'html' ? 'html' : 'svg';
    const exported = export_infographic(access.session.token, id, format);
    return file_response(req, access.session, exported);
  } catch (err) {
    return fail(err, 'infographic studio export');
  }
}
