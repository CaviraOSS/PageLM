import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { owner_key } from '../../../modules/db/sqlite.ts';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';
import { WorkspaceError, generation_scope_schema } from '../../../modules/workspace/contracts.ts';
import { validate_generation_scope } from '../../../modules/workspace/generation-evidence.ts';
import { start_flashcard_generation } from '../../../modules/next/flashcards.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ topic: z.string().trim().min(1).max(4000), scope: generation_scope_schema.optional() }).strict();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'topic required' }, 400);
  try {
    validate_generation_scope(owner_key(session.token), parsed.data.scope);
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'invalid scope' }, 400);
  }
  const id = start_flashcard_generation(session.token, parsed.data.topic, parsed.data.scope);
  return id ? reply({ ok: true, jobId: id, stream: `/ws/flashcards?flashcardsId=${id}` }, 202) : reply({ ok: false, error: 'flashcard generation busy' }, 429);
}
