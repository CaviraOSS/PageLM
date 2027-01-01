import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';
import {
  createSmartNotesSnapshot,
  deleteSmartNotesDocumentOnly,
  deleteSmartNotesSnapshot,
  getSmartNotesDocument,
  listSmartNotesSnapshots,
  restoreSmartNotesSnapshot,
} from '../../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const doc_id_schema = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/);

const snapshot_action_schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('snapshot'), label: z.string().trim().min(1).max(120) }).strict(),
  z.object({ action: z.literal('restore'), snapshotId: z.string().trim().min(1).max(80) }).strict(),
  z.object({ action: z.literal('deleteSnapshot'), snapshotId: z.string().trim().min(1).max(80) }).strict(),
]);

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const id = (await ctx.params).id;
  if (!doc_id_schema.safeParse(id).success) return reply({ ok: false, error: 'invalid id' }, 400);
  const found = getSmartNotesDocument(session.token, id);
  return found ? reply({ ok: true, ...found }) : reply({ ok: false, error: 'not found' }, 404);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const id = (await ctx.params).id;
  if (!doc_id_schema.safeParse(id).success) return reply({ ok: false, error: 'invalid id' }, 400);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  const parsed = snapshot_action_schema.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid snapshot action' }, 400);

  if (parsed.data.action === 'snapshot') {
    const snap = createSmartNotesSnapshot(session.token, id, parsed.data.label);
    return snap
      ? reply({ ok: true, snapshot: snap, snapshots: listSmartNotesSnapshots(session.token, id) })
      : reply({ ok: false, error: 'not found' }, 404);
  }
  if (parsed.data.action === 'restore') {
    const doc = restoreSmartNotesSnapshot(session.token, id, parsed.data.snapshotId);
    return doc
      ? reply({ ok: true, document: doc, snapshots: listSmartNotesSnapshots(session.token, id) })
      : reply({ ok: false, error: 'not found' }, 404);
  }
  const removed = deleteSmartNotesSnapshot(session.token, id, parsed.data.snapshotId);
  return removed
    ? reply({ ok: true, snapshots: listSmartNotesSnapshots(session.token, id) })
    : reply({ ok: false, error: 'not found' }, 404);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const id = (await ctx.params).id;
  if (!doc_id_schema.safeParse(id).success || !deleteSmartNotesDocumentOnly(session.token, id)) {
    return reply({ ok: false, error: 'not found' }, 404);
  }
  return reply({ ok: true });
}
