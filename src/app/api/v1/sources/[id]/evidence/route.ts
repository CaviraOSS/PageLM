import { NextRequest, NextResponse } from 'next/server';
import { api_error, envelope, is_uuid } from '../../../../../../modules/workspace/contracts.ts';
import { with_workspace_db } from '../../../../../../modules/workspace/db.ts';
import { resolve_source_evidence } from '../../../../../../modules/workspace/evidence.ts';
import { fail, not_found, read_session } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

const parse_positive_int = (raw: string | null): number | null | false => {
  if (raw === null || raw === '') return null;
  if (!/^[1-9]\d{0,6}$/.test(raw)) return false;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num >= 1 ? num : false;
};

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');

  const params = req.nextUrl.searchParams;
  const rawChunkId = params.get('chunkId');
  const rawPage = params.get('page');
  const rawSegment = params.get('segment');

  const specified = [rawChunkId, rawPage, rawSegment].filter(v => v !== null && v !== '').length;
  if (specified > 1) {
    return NextResponse.json(api_error('bad_request', 'specify at most one of chunkId, page, or segment'), {
      status: 400,
      headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    });
  }

  let chunkId: string | undefined;
  if (rawChunkId !== null && rawChunkId !== '') {
    if (!is_uuid(rawChunkId)) {
      return NextResponse.json(api_error('bad_request', 'invalid chunkId'), {
        status: 400,
        headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
      });
    }
    chunkId = rawChunkId;
  }

  const parsedPage = parse_positive_int(rawPage);
  if (parsedPage === false) {
    return NextResponse.json(api_error('bad_request', 'invalid page'), {
      status: 400,
      headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    });
  }

  const parsedSegment = parse_positive_int(rawSegment);
  if (parsedSegment === false) {
    return NextResponse.json(api_error('bad_request', 'invalid segment'), {
      status: 400,
      headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    });
  }

  try {
    const evidence = with_workspace_db(db =>
      resolve_source_evidence(db, access.owner, id, {
        ...(chunkId !== undefined ? { chunkId } : {}),
        ...(parsedPage !== null ? { page: parsedPage } : {}),
        ...(parsedSegment !== null ? { segment: parsedSegment } : {}),
      })
    );
    if (!evidence) return not_found('evidence not found');
    return NextResponse.json(envelope(evidence), {
      status: 200,
      headers: {
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (err) {
    return fail(err, 'source evidence');
  }
}
