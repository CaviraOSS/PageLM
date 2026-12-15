import { Readable } from 'node:stream';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply } from '../../modules/next_http.ts';
import { realtime_available } from '../../modules/next_quiz.ts';
import { chats, start_chat } from '../../modules/next_chat.ts';
import { owner_key } from '../../modules/flashcard_store.ts';
import { parse_upload } from '../../modules/upload.ts';
import { extract } from '../../modules/extract.ts';
import { serve_frontend } from '../../modules/frontend.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ q: z.string().trim().min(1).max(10000), chatId: z.uuid().optional() });
declare global { var __pagelm_uploads: Set<string> | undefined; }
const uploads = globalThis.__pagelm_uploads ||= new Set<string>();

export async function GET() { return serve_frontend(['chat']); }

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'session required' }, 401);
  if (!realtime_available()) return reply({ error: 'realtime server unavailable' }, 503);
  let body: unknown;
  const files: { filename: string; content: string }[] = [];
  const content_type = req.headers.get('content-type') || '';
  if (content_type.toLowerCase().startsWith('multipart/form-data')) {
    const owner = owner_key(session.token);
    if (!req.body) return reply({ error: 'invalid upload' }, 400);
    if (uploads.size >= 4 || uploads.has(owner)) return reply({ error: 'upload limit reached' }, 429);
    uploads.add(owner);
    try {
      const stream = Readable.fromWeb(req.body as unknown as import('node:stream/web').ReadableStream);
      const data = await parse_upload({ 'content-type': content_type }, stream);
      const parsed = input.safeParse(data);
      if (!parsed.success) return reply({ error: 'invalid request' }, 400);
      if (parsed.data.chatId && !chats().get(session.token, parsed.data.chatId)) return reply({ error: 'not found' }, 404);
      body = parsed.data;
      let total = 0;
      for (const file of data.files) {
        const content = await extract(file);
        total += content.length;
        if (total > 800000) return reply({ error: 'documents too large' }, 413);
        files.push({ filename: file.filename, content });
      }
    } catch { return reply({ error: 'invalid upload' }, 400); }
    finally { uploads.delete(owner); }
  } else {
    try { body = await read_body(req); } catch { return reply({ error: 'invalid body' }, 400); }
  }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid request' }, 400);
  if (req.signal.aborted) return reply({ error: 'request interrupted' }, 400);
  const result = start_chat(session.token, parsed.data.q, parsed.data.chatId, files);
  return 'id' in result ? reply({ ok: true, chatId: result.id, stream: `/ws/chat?chatId=${result.id}` }, 202) : reply({ error: result.error }, result.status);
}
