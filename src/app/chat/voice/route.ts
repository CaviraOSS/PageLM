import { NextRequest } from 'next/server';
import { z } from 'zod';
import { CHAT_ACADEMIC_LEVELS } from '../../../modules/ai/chat-controls.ts';
import { run_voice_tutor_turn } from '../../../modules/next/chat.ts';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';
import { uuid_schema, WORKSPACE_LIMITS, WorkspaceError } from '../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const voice_input = z.object({
  text: z.string().trim().min(1).max(3000),
  chatId: z.uuid().optional(),
  notebookId: uuid_schema.optional(),
  sourceIds: z.array(uuid_schema).max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES).optional(),
  level: z.enum(CHAT_ACADEMIC_LEVELS).optional(),
  socratic: z.boolean().optional(),
  temporary: z.boolean().optional(),
  tutorId: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  speakServerTts: z.boolean().optional(),
}).strict();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  const parsed = voice_input.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, error: 'invalid voice request' }, 400);
  }
  try {
    const result = await run_voice_tutor_turn(session.token, parsed.data, { signal: req.signal });
    if ('error' in result) {
      return reply({ ok: false, ...(result.code ? { code: result.code } : {}), error: result.error }, result.status);
    }
    return reply(result);
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'voice tutor turn failed' }, 502);
  }
}
