import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { chat_store } from '../../../modules/chat_store.ts';
import { allowed, get_session, reply, set_session } from '../../../modules/next_http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let store: ReturnType<typeof chat_store> | undefined;
const chats = () => {
  if (!store) {
    const file = join(process.cwd(), 'storage', 'chats.sqlite');
    store = chat_store(file);
    chmodSync(file, 0o600);
  }
  return store;
};

export async function GET(req: NextRequest, context: { params: Promise<{ id?: string[] }> }) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const id = (await context.params).id || [];
  if (id.length > 1 || (id.length && !z.uuid().safeParse(id[0]).success)) return reply({ error: 'not found' }, 404);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const db = chats();
  if (!id.length) return set_session(reply({ ok: true, chats: db.list(session.token) }), req, session);
  const chat = db.get(session.token, id[0]);
  const res = chat ? reply({ ok: true, chat, messages: db.messages(session.token, id[0]) }) : reply({ error: 'not found' }, 404);
  return set_session(res, req, session);
}
