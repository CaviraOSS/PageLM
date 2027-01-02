import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import { delete_notes, get_notes } from '../../../../modules/study/smartnotes.ts';
import { getSmartNotesDocument, renderExportFromDocument } from '../../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseNoteFileParam(filename: string): { id: string; ext: 'pdf' | 'md' | 'html' | 'docx' | 'json' } | null {
  const match = filename.match(/^([a-f0-9-]{36})\.(pdf|md|html|docx|json)$/i);
  if (!match) return null;
  const id = match[1];
  const ext = match[2].toLowerCase() as 'pdf' | 'md' | 'html' | 'docx' | 'json';
  return z.uuid().safeParse(id).success ? { id, ext } : null;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  const filename = (await ctx.params).id;
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const parsed = parseNoteFileParam(filename);
  if (!parsed) return reply({ error: 'not found' }, 404);

  if (parsed.ext === 'pdf') {
    const pdf = get_notes(session.token, parsed.id);
    return pdf
      ? new Response(new Uint8Array(pdf), {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="notes.pdf"',
            'x-content-type-options': 'nosniff',
            'cache-control': 'no-store',
          },
        })
      : reply({ error: 'not found' }, 404);
  }

  const stored = getSmartNotesDocument(session.token, parsed.id);
  if (!stored) return reply({ error: 'not found' }, 404);

  if (parsed.ext === 'json') {
    return reply({ ok: true, document: stored.document, snapshots: stored.snapshots });
  }

  const exported = await renderExportFromDocument(stored.document, parsed.ext);
  return new Response(new Uint8Array(exported.bytes), {
    headers: {
      'content-type': exported.contentType,
      'content-disposition': `attachment; filename="${exported.filename}"`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  const filename = (await ctx.params).id;
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const id = filename.endsWith('.pdf') ? filename.slice(0, -4) : '';
  if (!z.uuid().safeParse(id).success || !delete_notes(session.token, id)) return reply({ error: 'not found' }, 404);
  return reply({ ok: true });
}
