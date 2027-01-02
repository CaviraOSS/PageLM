import type { NextRequest } from 'next/server';
import { fail, guard, read_json, revision_header } from '../_lib.ts';
import { WorkspaceError, patch_artifact_input_schema } from '../../../../../modules/workspace/contracts.ts';
import { delete_artifact, get_artifact, patch_artifact } from '../../../../../modules/workspace/artifacts.ts';
import '../../../../../modules/study/report.ts';
import '../../../../../modules/study/video.ts';
import '../../../../../modules/study/smartnotes.ts';
import '../../../../../modules/audio/podcast.ts';
import '../../../../../modules/study/flashcards.ts';
import '../../../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

const invalid = (id: string) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export async function GET(req: NextRequest, ctx: context) {
  return guard(req, async (_token, owner) => {
    const { id } = await ctx.params;
    if (invalid(id)) return fail(new WorkspaceError('not_found', 'artifact not found'));
    return Response.json({ ok: true, artifact: get_artifact(owner, id) }, { headers: { 'cache-control': 'no-store' } });
  });
}

export async function PATCH(req: NextRequest, ctx: context) {
  return guard(req, async (_token, owner) => {
    const { id } = await ctx.params;
    if (invalid(id)) return fail(new WorkspaceError('not_found', 'artifact not found'));
    let body: unknown;
    try { body = await read_json(req); } catch { return fail(new WorkspaceError('bad_request', 'invalid request')); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(new WorkspaceError('bad_request', 'invalid request'));
    const header = revision_header(req.headers.get('if-match'));
    if (header === false) return fail(new WorkspaceError('bad_request', 'invalid If-Match revision'));
    const parsed = patch_artifact_input_schema.safeParse(header === null ? body : { ...body, revision: header });
    if (!parsed.success) return fail(new WorkspaceError('bad_request', parsed.error.issues[0]?.message ?? 'invalid request'));
    return Response.json({ ok: true, artifact: patch_artifact(owner, id, parsed.data) }, { headers: { 'cache-control': 'no-store' } });
  });
}

export async function DELETE(req: NextRequest, ctx: context) {
  return guard(req, async (_token, owner) => {
    const { id } = await ctx.params;
    if (invalid(id)) return fail(new WorkspaceError('not_found', 'artifact not found'));
    const header = revision_header(req.headers.get('if-match'));
    if (header === false) return fail(new WorkspaceError('bad_request', 'invalid If-Match revision'));
    return Response.json({ ok: true, ...delete_artifact(owner, id, { revision: header }) }, { headers: { 'cache-control': 'no-store' } });
  });
}
