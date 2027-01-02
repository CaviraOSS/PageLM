import type { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fail, guard, read_json, valid_kind } from './_lib.ts';
import { WorkspaceError, uuid_schema } from '../../../../modules/workspace/contracts.ts';
import { list_artifacts, payload_adapter, project_legacy_artifacts, save_artifact } from '../../../../modules/workspace/artifacts.ts';
import '../../../../modules/study/report.ts';
import '../../../../modules/study/video.ts';
import '../../../../modules/study/smartnotes.ts';
import '../../../../modules/audio/podcast.ts';
import '../../../../modules/study/flashcards.ts';
import '../../../../modules/study/examlab.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const create_schema = z.object({
  kind: z.enum(['mindmap', 'quiz']),
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  topic: z.string().trim().max(200).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  scope: z.object({ notebookId: uuid_schema.optional(), sourceIds: z.array(uuid_schema).max(8).optional() }).strict().optional(),
  content: z.unknown(),
}).strict();

export async function GET(req: NextRequest) {
  return guard(req, (_token, owner) => {
    const url = req.nextUrl.searchParams;
    const kind = valid_kind(url.get('kind'));
    if (kind === false) return fail(new WorkspaceError('bad_request', 'invalid artifact kind'));
    const notebookId = url.get('notebookId');
    if (notebookId && !uuid_schema.safeParse(notebookId).success) return fail(new WorkspaceError('bad_request', 'invalid notebook id'));
    project_legacy_artifacts(owner);
    return Response.json({ ok: true, ...list_artifacts(owner, { notebookId, kind, cursor: url.get('cursor'), limit: url.get('limit') }) }, { headers: { 'cache-control': 'no-store' } });
  });
}

export async function POST(req: NextRequest) {
  return guard(req, async (_token, owner) => {
    let body: unknown;
    try { body = await read_json(req); } catch { return fail(new WorkspaceError('bad_request', 'invalid request')); }
    const parsed = create_schema.safeParse(body);
    if (!parsed.success) return fail(new WorkspaceError('bad_request', 'invalid request'));
    const input = parsed.data;
    const adapter = payload_adapter(input.kind);
    if (!adapter || adapter.payloadDb) return fail(new WorkspaceError('bad_request', `${input.kind} artifacts are created by their generation endpoint`));
    const { artifact } = save_artifact(owner, {
      kind: input.kind, payloadId: randomUUID(), title: input.title, description: input.description, topic: input.topic,
      settings: input.settings, scope: input.scope, content: input.content,
    });
    return Response.json({ ok: true, artifact }, { headers: { 'cache-control': 'no-store' } });
  });
}
