import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { smartnotes_template_schema } from '../../../modules/study/smartnotes-blocks.ts';
import { listSmartNotesTemplates, saveSmartNotesTemplate } from '../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  return set_session(reply({ ok: true, templates: listSmartNotesTemplates(session.token) }), req, session);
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
  const parsed = smartnotes_template_schema.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid template' }, 400);
  const template = saveSmartNotesTemplate(session.token, parsed.data);
  return set_session(reply({ ok: true, template, templates: listSmartNotesTemplates(session.token) }), req, session);
}
