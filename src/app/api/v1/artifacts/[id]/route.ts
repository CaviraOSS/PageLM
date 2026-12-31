import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, guard, read_json, revision_header } from '../_lib.ts';
import { WorkspaceError, patch_artifact_input_schema } from '../../../../../modules/workspace/contracts.ts';
import { delete_artifact, get_artifact, patch_artifact } from '../../../../../modules/workspace/artifacts.ts';
import '../../../../../modules/study/report.ts';
import '../../../../../modules/study/video.ts';
import '../../../../../modules/study/smartnotes.ts';
import '../../../../../modules/audio/podcast.ts';
import '../../../../../modules/study/flashcards.ts';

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
    const header = revision_header(req.headers.get('if-match'));
    if (header === false) return fail(new WorkspaceError('bad_request', 'invalid If-Match revision'));
    const parsed = patch_artifact_input_schema.partial({ revision: true }).extend({ content: z.unknown().optional() }).safeParse({ ...body as object, revision: header ?? (body as { revision?: unknown }).revision });
    if (!parsed.success || parsed.data.revision === undefined) return fail(new WorkspaceError('bad_request', 'revision is required'));
    const { revision, content, ...rest } = parsed.data;
    return Response.json({ ok: true, artifact: patch_artifact(owner, id, { ...rest, revision, ...(content !== undefined ? { content } : {}) }) }, { headers: { 'cache-control': 'no-store' } });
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
