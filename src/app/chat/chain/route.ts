import { NextRequest } from 'next/server';
import { z } from 'zod';
import { CHAT_CHAIN_TOOLS } from '../../../modules/ai/tool-chaining.ts';
import { chain_chat_to_studio } from '../../../modules/next/chat.ts';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';
import { uuid_schema, WORKSPACE_LIMITS, WorkspaceError } from '../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const chain_input = z.object({
  tool: z.enum(CHAT_CHAIN_TOOLS),
  chatId: z.uuid().optional(),
  seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  topicOrPrompt: z.string().trim().max(2000).optional(),
  notebookId: uuid_schema.optional(),
  sourceIds: z.array(uuid_schema).max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES).optional(),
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
  const parsed = chain_input.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, error: 'invalid studio chain request' }, 400);
  }
  try {
    const chained = await chain_chat_to_studio(session.token, parsed.data, { signal: req.signal });
    return reply({ ok: true, chained });
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'studio tool chaining failed' }, 502);
  }
}
