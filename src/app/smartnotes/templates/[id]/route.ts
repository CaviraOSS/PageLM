import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply } from '../../../../modules/next/http.ts';
import { deleteSmartNotesTemplate, listSmartNotesTemplates } from '../../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const tpl_id_schema = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/);

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const id = (await ctx.params).id;
  if (!tpl_id_schema.safeParse(id).success || !deleteSmartNotesTemplate(session.token, id)) {
    return reply({ ok: false, error: 'not found' }, 404);
  }
  return reply({ ok: true, templates: listSmartNotesTemplates(session.token) });
}
