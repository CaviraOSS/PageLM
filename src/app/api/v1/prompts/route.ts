import { NextRequest } from 'next/server';
import {
  createPromptTemplate,
  listPromptTemplates,
} from '../../../../modules/ai/prompt-library.ts';
import { allowed, get_session, read_body, reply, set_session } from '../../../../modules/next/http.ts';
import { WorkspaceError } from '../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const q = req.nextUrl.searchParams.get('q') ?? undefined;
  const tag = req.nextUrl.searchParams.get('tag') ?? undefined;
  const category = req.nextUrl.searchParams.get('category') ?? undefined;
  const data = listPromptTemplates(session.token, { q, tag, category });
  return set_session(reply({ ok: true, ...data }), req, session);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  try {
    const prompt = createPromptTemplate(session.token, body);
    return reply({ ok: true, prompt }, 201);
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'failed to save prompt template' }, 500);
  }
}
