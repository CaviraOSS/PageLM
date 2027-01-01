import type { NextRequest } from 'next/server';
import { fail, read_json, read_session, send } from '../_lib.ts';
import { cache_stats, clear_cache, prune_cache } from '../../../../../modules/providers/cache.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, cache_stats(access.owner, process.env));
  } catch (err) {
    return fail(err, 'cache stats failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req).catch(() => ({}));
    const action = body && typeof body === 'object' && !Array.isArray(body) ? String((body as Record<string, unknown>).action || 'clear') : 'clear';
    if (action === 'prune') {
      const pruned = prune_cache(process.env);
      return send(req, access.session, { ...pruned, stats: cache_stats(access.owner, process.env) });
    }
    if (action !== 'clear') return send(req, access.session, { cleared: 0, stats: cache_stats(access.owner, process.env) });
    const cleared = clear_cache(access.owner, process.env);
    return send(req, access.session, { ...cleared, stats: cache_stats(access.owner, process.env) });
  } catch (err) {
    return fail(err, 'cache update failed');
  }
}
