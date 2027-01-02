import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../providers/_lib.ts';
import { enqueue_job, kick_queue, list_jobs, QueueError } from '../../../../modules/providers/queue.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const url = req.nextUrl.searchParams;
    const limitRaw = Number(url.get('limit'));
    const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
    return send(req, access.session, list_jobs(access.owner, { status: url.get('status'), limit }, process.env));
  } catch (err) {
    return fail(err, 'queue list failed');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    const job = enqueue_job({
      owner: access.owner,
      task: input.task,
      prompt: input.prompt,
      topic: input.topic,
      history: input.history,
      schema: input.schema,
      provider: input.provider,
      model: input.model,
      options: input.options
    }, process.env);
    kick_queue(access.owner, process.env);
    return send(req, access.session, job, 201);
  } catch (err) {
    if (err instanceof QueueError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'queue enqueue failed');
  }
}
