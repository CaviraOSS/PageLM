import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { smartnotes_document_schema } from '../../../modules/study/smartnotes-blocks.ts';
import { listSmartNotesDocuments, upsertSmartNotesDocument } from '../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const save_payload = z.object({
  document: smartnotes_document_schema,
  snapshotLabel: z.string().trim().max(120).optional(),
}).strict();

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  return set_session(reply({ ok: true, documents: listSmartNotesDocuments(session.token) }), req, session);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  const parsed = save_payload.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid document' }, 400);
  try {
    const saved = upsertSmartNotesDocument(session.token, parsed.data.document, {
      snapshotLabel: parsed.data.snapshotLabel,
    });
    return set_session(reply({ ok: true, ...saved }), req, session);
  } catch {
    return reply({ ok: false, error: 'could not save document' }, 403);
  }
}
