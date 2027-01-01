import { NextRequest } from 'next/server';
import { export_slide_deck } from '../../../../../../modules/studios-visual/slides.ts';
import { fail, file_response, read_session } from '../_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const rawFmt = req.nextUrl.searchParams.get('format') ?? 'pptx';
    const format = rawFmt === 'html' ? 'html' : rawFmt === 'md' ? 'md' : 'pptx';
    const exported = await export_slide_deck(access.session.token, id, format);
    return file_response(req, access.session, exported);
  } catch (err) {
    return fail(err, 'slide studio export');
  }
}
