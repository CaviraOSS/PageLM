import { NextRequest, NextResponse } from 'next/server';
import { admin_only, fail, reply } from '../providers/_lib.ts';
import { build_sdk_source, SDK_FILENAME, sdk_metadata } from '../../../../modules/ecosystem/sdk.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    if (['1', 'true'].includes(req.nextUrl.searchParams.get('meta') || '')) {
      return reply({ success: true, data: sdk_metadata() });
    }
    const source = build_sdk_source();
    return new NextResponse(source, {
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'content-disposition': `attachment; filename="${SDK_FILENAME}"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    });
  } catch (err) {
    return fail(err, 'SDK generation failed');
  }
}
