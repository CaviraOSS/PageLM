import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  branch_chat,
  delete_chat,
  get_chat,
  get_ephemeral_artifact,
  get_widget_artifact,
  list_chats,
  patch_ephemeral_artifact,
  patch_widget_artifact,
  select_comparison_candidate,
} from '../../../modules/next/chat.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { realtime_jobs } from '../../../modules/realtime/jobs.ts';
import { setup_required } from '../../../modules/llm/setup.ts';
import { is_uuid, parse_if_match_revision } from '../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
let jobs: ReturnType<typeof realtime_jobs> | undefined;

const branch_body_schema = z.object({
  uptoSeq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
}).strict();

const select_model_schema = z.object({
  seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  candidateId: z.string().trim().min(1).max(64),
}).strict();

const patch_ephemeral_artifact_schema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  content: z.unknown().optional(),
  revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
}).strict().refine(v => v.title !== undefined || v.content !== undefined, 'at least one mutable field must be provided');

export async function GET(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length === 2 && id[0] === 'widgets' && z.uuid().safeParse(id[1]).success) {
    const session = get_session(req);
    if (!session) return reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
    const widget = get_widget_artifact(session.token, id[1]);
    return widget
      ? reply({ ok: true, artifact: widget })
      : reply({ ok: false, code: 'not_found', error: 'widget not found' }, 404);
  }
  if (id.length === 3 && id[1] === 'artifacts' && z.uuid().safeParse(id[0]).success && z.uuid().safeParse(id[2]).success) {
    const session = get_session(req);
    if (!session) return reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
    const artifact = get_ephemeral_artifact(session.token, id[0], id[2]);
    return artifact
      ? reply({ ok: true, artifact })
      : reply({ ok: false, code: 'not_found', error: 'artifact not found' }, 404);
  }
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const cursor = req.nextUrl.searchParams.get('before');
  if (cursor !== null && (!id.length || !/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) return reply({ error: 'invalid cursor' }, 400);
  const notebookId = req.nextUrl.searchParams.get('notebookId');
  if (notebookId !== null && notebookId !== '' && (id.length || !is_uuid(notebookId))) {
    return reply({ ok: false, code: 'bad_request', error: 'invalid notebookId' }, 400);
  }
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  // Check the job first: a completed job has already saved its answer before it becomes inactive.
  let job = id.length && cursor === null ? (jobs ||= realtime_jobs()).active_chat(session.token, id[0]) : null;
  let data = id.length ? get_chat(session.token, id[0], cursor === null ? undefined : Number(cursor)) : null;
  if (data && id.length && cursor === null) {
    const current = jobs?.active_chat(session.token, id[0]);
    if (current && current !== job) { job = current; data = get_chat(session.token, id[0]); }
  }
  let res;
  if (id.length) {
    res = data
      ? reply({ ok: true, ...data, ...(job ? { stream: `/ws/chat?chatId=${id[0]}&jobId=${job}` } : {}) })
      : reply({ error: 'not found' }, 404);
  } else if (notebookId) {
    const chats = list_chats(session.token, { notebookId });
    res = chats
      ? reply({ ok: true, chats, notebookId, setupRequired: setup_required(process.env) })
      : reply({ ok: false, code: 'not_found', error: 'notebook not found' }, 404);
  } else {
    res = reply({ ok: true, chats: list_chats(session.token), setupRequired: setup_required(process.env) });
  }
  return set_session(res, req, session);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (id.length === 2 && id[1] === 'select-model' && z.uuid().safeParse(id[0]).success) {
    const session = get_session(req);
    if (!session) return reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
    let body: unknown;
    try { body = await read_body(req); } catch { return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400); }
    const parsed = select_model_schema.safeParse(body);
    if (!parsed.success) return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400);
    const updated = select_comparison_candidate(session.token, id[0], parsed.data.seq, parsed.data.candidateId);
    if ('error' in updated) {
      return reply({ ok: false, code: updated.error, error: updated.message }, updated.status);
    }
    return reply(updated);
  }
  if (id.length !== 2 || id[1] !== 'branch' || !z.uuid().safeParse(id[0]).success) {
    return reply({ error: 'not found' }, 404);
  }
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  let body: unknown = {};
  if (req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    try { body = await read_body(req); } catch { return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400); }
  }
  const parsed = branch_body_schema.safeParse(body ?? {});
  if (!parsed.success) return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400);
  const result = branch_chat(session.token, id[0], parsed.data);
  if ('error' in result) {
    return reply({ ok: false, ...(result.code ? { code: result.code } : {}), error: result.error }, result.status);
  }
  return reply({
    ok: true,
    chatId: result.id,
    chat: {
      id: result.id,
      title: result.title,
      at: result.at,
      ...(result.notebookId ? { notebookId: result.notebookId } : {}),
      ...(result.temporary ? { temporary: true } : {}),
      branchOf: result.branchOf,
    },
  }, 201);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ ok: false, code: 'forbidden', error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  const isPersistentWidget = id.length === 2 && id[0] === 'widgets' && z.uuid().safeParse(id[1]).success;
  const isEphemeralArtifact = id.length === 3 && id[1] === 'artifacts' && z.uuid().safeParse(id[0]).success && z.uuid().safeParse(id[2]).success;
  if (!isPersistentWidget && !isEphemeralArtifact) {
    return reply({ ok: false, code: 'not_found', error: 'not found' }, 404);
  }
  const session = get_session(req);
  if (!session) return reply({ ok: false, code: 'unauthorized', error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400); }
  const parsed = patch_ephemeral_artifact_schema.safeParse(body);
  if (!parsed.success) return reply({ ok: false, code: 'bad_request', error: 'invalid request' }, 400);
  const ifMatch = req.headers.get('if-match');
  const headerRev = ifMatch ? parse_if_match_revision(ifMatch) : null;
  if (ifMatch && headerRev === null) return reply({ ok: false, code: 'bad_request', error: 'invalid If-Match revision' }, 400);
  const revision = headerRev ?? parsed.data.revision;
  if (!revision) return reply({ ok: false, code: 'bad_request', error: 'revision is required' }, 400);
  const updated = isPersistentWidget
    ? patch_widget_artifact(session.token, id[1], {
        title: parsed.data.title,
        content: parsed.data.content,
        revision,
      })
    : patch_ephemeral_artifact(session.token, id[0], id[2], {
        title: parsed.data.title,
        content: parsed.data.content,
        revision,
      });
  if ('error' in updated) {
    return reply({ ok: false, code: updated.error, error: updated.message }, updated.status);
  }
  return reply({ ok: true, artifact: updated.artifact });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  if (!z.uuid().safeParse(id[0]).success || (id.length !== 1 && !(id.length === 3 && id[1] === 'documents' && z.uuid().safeParse(id[2]).success))) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const result = delete_chat(session.token, id[0], id[2]);
  return result === 'ok' ? reply({ ok: true }) : reply({ error: result }, result === 'chat busy' ? 409 : result === 'unsafe storage mode' ? 503 : 404);
}
