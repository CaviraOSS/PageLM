import { NextRequest } from 'next/server';
import { admin_only, fail, optional_owner, read_json, reply } from '../_lib.ts';
import { BenchmarkError, list_benchmark_runs, run_benchmark } from '../../../../../modules/providers/benchmark.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const owner = optional_owner(req);
    return reply({ success: true, data: { runs: list_benchmark_runs(owner, process.env), generated_at: Date.now() } });
  } catch (err) {
    return fail(err, 'benchmark history failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    const run = await run_benchmark({ ...input, owner: optional_owner(req) }, process.env, req.signal);
    return reply({ success: true, data: run });
  } catch (err) {
    if (err instanceof BenchmarkError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'benchmark run failed');
  }
}
