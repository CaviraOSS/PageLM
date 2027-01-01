import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply, set_session } from '../../../modules/next/http.ts';
import { generation_scope_schema } from '../../../modules/workspace/contracts.ts';
import { add_card, delete_card, due_count, FlashcardError, import_cards, list_cards, review_card } from '../../../modules/study/flashcards.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id?: string[] }> };
const deck_meta_schema = z.object({ title: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), scope: generation_scope_schema.optional() }).strict();
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const read_json = async (req: NextRequest): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) throw new Error('invalid body');
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > MAX_BODY_BYTES) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

const error_reply = (err: unknown) => {
  if (err instanceof FlashcardError) return reply({ error: err.code }, err.status);
  throw err;
};

export async function GET(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  if ((await ctx.params).id?.length) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const flashcards = list_cards(session.token);
  return set_session(reply({ ok: true, flashcards, due: due_count(flashcards) }), req, session);
}

export async function POST(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id || [];
  const review = id.length === 2 && id[1] === 'review' ? id[0] : null;
  const importing = id.length === 1 && id[0] === 'import';
  if (id.length && !review && !importing) return reply({ error: 'not found' }, 404);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  let body: unknown;
  try { body = await read_json(req); } catch { return reply({ error: 'invalid body' }, 400); }
  try {
    if (review) return reply({ ok: true, review: review_card(session.token, review, body) });
    if (importing) {
      const meta = body && typeof body === 'object' && !Array.isArray(body) && 'deck' in body && body.deck && typeof body.deck === 'object' && !Array.isArray(body.deck)
        ? deck_meta_schema.parse(body.deck) : undefined;
      const result = import_cards(session.token, meta ? { cards: (body as { cards: unknown }).cards } : body, meta ? { title: meta.title, description: meta.description, scope: meta.scope, settings: { format: 'pagelm' } } : undefined);
      return reply({ ok: true, imported: result.imported, flashcards: result.flashcards, ...(result.artifactId ? { artifactId: result.artifactId } : {}) });
    }
    return reply({ ok: true, flashcard: add_card(session.token, body) });
  } catch (err) { return error_reply(err); }
}

export async function DELETE(req: NextRequest, ctx: context) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await ctx.params).id;
  if (!id || id.length !== 1 || !z.uuid().safeParse(id[0]).success) return reply({ error: 'invalid id' }, 400);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  delete_card(session.token, id[0]);
  return reply({ ok: true });
}
