import { Readable } from 'node:stream';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { extract } from '../../modules/documents/extract.ts';
import { start_chat } from '../../modules/next/chat.ts';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';
import { realtime_jobs } from '../../modules/realtime/jobs.ts';
import { parse_upload } from '../../modules/documents/upload.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ q: z.string().trim().min(1).max(10000), chatId: z.uuid().optional(), mode: z.enum(['Chat', 'Explain', 'Summarize']).optional(), length: z.enum(['Short', 'Medium', 'Detailed']).optional(), memory: z.boolean().optional(), web: z.boolean().optional() }).strict();
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ error: 'realtime server unavailable' }, 503);
  let body: unknown;
  const files: { filename: string; content: string }[] = [];
  if (req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    if (!req.body) return reply({ error: 'invalid upload' }, 400);
    const queue = jobs ||= realtime_jobs(), job = queue.create(session.token, 'upload');
    if (!job) return reply({ error: 'upload limit reached' }, 429);
    try {
      const stream = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
      const data = await parse_upload(Object.fromEntries(req.headers), stream);
      body = { q: data.q, ...(data.chatId ? { chatId: data.chatId } : {}), ...(data.mode ? { mode: data.mode } : {}), ...(data.length ? { length: data.length } : {}), ...(data.memory ? { memory: data.memory === 'true' } : {}), ...(data.web !== undefined ? { web: data.web === 'true' } : {}) };
      if (!input.safeParse(body).success) return reply({ error: 'invalid request' }, 400);
      globalThis.__pagelm_extract_worker = join(process.cwd(), 'dist', 'modules', 'documents', 'extract_worker.js');
      let total = 0;
      for (const file of data.files) {
        const content = await extract(file, req.signal);
        total += content.length;
        if (total > 800000) return reply({ error: 'documents too large' }, 413);
        files.push({ filename: file.filename, content });
      }
    } catch { return reply({ error: 'invalid upload' }, 400); }
    finally { queue.finish(job); }
  } else {
    try { body = await read_body(req); } catch { return reply({ error: 'invalid request' }, 400); }
  }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid request' }, 400);
  if (req.signal.aborted) return reply({ error: 'request aborted' }, 400);
  const result = start_chat(session.token, parsed.data.q, parsed.data.chatId, files, parsed.data);
  if ('error' in result) return reply({ error: result.error }, result.status);
  return reply({ ok: true, chatId: result.id, documents: result.documents, stream: `/ws/chat?chatId=${result.id}&jobId=${result.job}` }, 202);
}
