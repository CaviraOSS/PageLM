import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import { parseDeepLink } from '../../../../../modules/platform/deep-link.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const raw = req.nextUrl.searchParams.get('url') ?? '';
    if (!raw) return send(req, access.session, { ok: false, error: 'url query parameter is required' }, 400);
    const validation = parseDeepLink(raw);
    return send(req, access.session, { ok: validation.valid, ...validation }, validation.valid ? 200 : 400);
  } catch (err) {
    return fail(err, 'deep link validation');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const body = (await read_body(req)) as Record<string, unknown>;
    const raw = body && typeof body === 'object' ? body.url : undefined;
    if (typeof raw !== 'string' || !raw) {
      return send(req, access.session, { ok: false, error: 'url is required' }, 400);
    }
    const validation = parseDeepLink(raw);
    return send(req, access.session, { ok: validation.valid, ...validation }, validation.valid ? 200 : 400);
  } catch (err) {
    return fail(err, 'deep link validation');
  }
}
