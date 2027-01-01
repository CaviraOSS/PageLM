import { NextRequest } from 'next/server';
import { admin_only, fail, reply } from '../_lib.ts';
import { capability_matrix } from '../../../../../modules/providers/capabilities.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const refresh = ['1', 'true'].includes(req.nextUrl.searchParams.get('refresh') || '');
    return reply({ success: true, data: await capability_matrix(process.env, { refresh }) });
  } catch (err) {
    return fail(err, 'capability detection failed');
  }
}
