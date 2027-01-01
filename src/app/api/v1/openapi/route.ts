import { NextRequest, NextResponse } from 'next/server';
import { admin_only, fail } from '../providers/_lib.ts';
import { build_openapi_spec } from '../../../../modules/ecosystem/openapi.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const spec = build_openapi_spec();
    const download = ['1', 'true'].includes(req.nextUrl.searchParams.get('download') || '');
    return new NextResponse(JSON.stringify(spec, null, 2), {
      status: 200,
      headers: {
        'content-type': 'application/openapi+json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...(download ? { 'content-disposition': 'attachment; filename="pagelm-openapi.json"' } : {})
      }
    });
  } catch (err) {
    return fail(err, 'openapi document failed');
  }
}
