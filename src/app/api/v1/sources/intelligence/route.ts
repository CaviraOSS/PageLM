import { NextRequest } from 'next/server';
import { list_library_intelligence } from '../../../../../modules/workspace/source-intel.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const data = list_library_intelligence(access.owner);
    return send(req, access.session, { ok: true, ...data });
  } catch (err) {
    return fail(err, 'source intelligence');
  }
}
