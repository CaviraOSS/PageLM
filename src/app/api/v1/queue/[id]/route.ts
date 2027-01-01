import { NextRequest } from 'next/server';
import { fail, read_json, read_session, reply, send } from '../../providers/_lib.ts';
import { cancel_job, delete_job, get_job, kick_queue, QueueError, resume_job, retry_job } from '../../../../../modules/providers/queue.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const job = get_job(id, access.owner, process.env);
    if (!job) return reply({ success: false, message: 'queue job not found' }, 404);
    return send(req, access.session, job);
  } catch (err) {
    return fail(err, 'queue job read failed');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const action = String((body as Record<string, unknown>).action || '');
    let job;
    if (action === 'cancel') job = cancel_job(id, access.owner, process.env);
    else if (action === 'retry') { job = retry_job(id, access.owner, process.env); kick_queue(access.owner, process.env); }
    else if (action === 'resume') { job = resume_job(id, access.owner, process.env); kick_queue(access.owner, process.env); }
    else return reply({ success: false, message: 'action must be cancel, retry, or resume' }, 400);
    return send(req, access.session, job);
  } catch (err) {
    if (err instanceof QueueError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'queue action failed');
  }
}

export async function DELETE(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const { id } = await ctx.params;
    return send(req, access.session, delete_job(id, access.owner, process.env));
  } catch (err) {
    if (err instanceof QueueError) return reply({ success: false, message: err.message }, err.status);
    return fail(err, 'queue delete failed');
  }
}
