import { NextRequest } from 'next/server';
import { fail, read_json, read_session, send } from '../../providers/_lib.ts';
import { process_queue } from '../../../../../modules/providers/queue.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req).catch(() => ({}));
    const limitRaw = body && typeof body === 'object' && !Array.isArray(body) ? Number((body as Record<string, unknown>).limit) : 4;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20, Math.floor(limitRaw))) : 4;
    const result = await process_queue({ owner: access.owner, env: process.env, limit, signal: req.signal });
    return send(req, access.session, result);
  } catch (err) {
    return fail(err, 'queue processing failed');
  }
}
