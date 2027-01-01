import { Readable } from 'node:stream';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { extractDetailed } from '../../modules/documents/extract.ts';
import { CHAT_EXTENDED_ARTIFACT_KINDS, start_chat, type ChatUploadFile } from '../../modules/next/chat.ts';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';
import { realtime_jobs } from '../../modules/realtime/jobs.ts';
import { parse_upload } from '../../modules/documents/upload.ts';
import { CHAT_ACADEMIC_LEVELS, CHAT_MODES, CHAT_RESPONSE_LENGTHS } from '../../modules/ai/chat-controls.ts';
import { uuid_schema, WORKSPACE_LIMITS } from '../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const compare_model_item = z.object({
  provider: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(160),
}).strict();

const tutor_id_schema = z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);

const extra_controls_schema = z.object({
  level: z.enum(CHAT_ACADEMIC_LEVELS).optional(),
  socratic: z.boolean().optional(),
  temporary: z.boolean().optional(),
  deepResearch: z.boolean().optional(),
  compareModels: z.array(compare_model_item).min(2).max(3).optional(),
  tutorId: tutor_id_schema.optional(),
}).strict();

const input = z.object({
  q: z.string().trim().min(1).max(10000),
  chatId: z.uuid().optional(),
  notebookId: uuid_schema.optional(),
  sourceIds: z.array(uuid_schema)
    .max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES)
    .refine(ids => new Set(ids).size === ids.length, 'sourceIds must be unique')
    .optional(),
  mode: z.enum(CHAT_MODES).optional(),
  length: z.enum(CHAT_RESPONSE_LENGTHS).optional(),
  level: z.enum(CHAT_ACADEMIC_LEVELS).optional(),
  socratic: z.boolean().optional(),
  temporary: z.boolean().optional(),
  memory: z.boolean().optional(),
  web: z.boolean().optional(),
  artifactKind: z.enum(CHAT_EXTENDED_ARTIFACT_KINDS).optional(),
  deepResearch: z.boolean().optional(),
  compareModels: z.array(compare_model_item).min(2).max(3).optional(),
  tutorId: tutor_id_schema.optional(),
}).strict();

let jobs: ReturnType<typeof realtime_jobs> | undefined;

function readHeaderControls(req: NextRequest): z.infer<typeof extra_controls_schema> | false {
  const raw = req.headers.get('x-pagelm-chat-controls');
  if (!raw) return {};
  if (raw.length > 2048) return false;
  try {
    const parsed = extra_controls_schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : false;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ error: 'realtime server unavailable' }, 503);
  const headerControls = readHeaderControls(req);
  if (headerControls === false) return reply({ error: 'invalid request' }, 400);
  let body: unknown;
  const files: ChatUploadFile[] = [];
  if (req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    if (!req.body) return reply({ error: 'invalid upload' }, 400);
    const queue = jobs ||= realtime_jobs(), job = queue.create(session.token, 'upload');
    if (!job) return reply({ error: 'upload limit reached' }, 429);
    try {
      const stream = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
      const data = await parse_upload(Object.fromEntries(req.headers), stream);
      let parsedSourceIds: unknown = undefined;
      if (data.sourceIds !== undefined) {
        try { parsedSourceIds = JSON.parse(data.sourceIds); }
        catch { return reply({ error: 'invalid request' }, 400); }
      }
      body = {
        q: data.q,
        ...(data.chatId ? { chatId: data.chatId } : {}),
        ...(data.notebookId ? { notebookId: data.notebookId } : {}),
        ...(parsedSourceIds !== undefined ? { sourceIds: parsedSourceIds } : {}),
        ...(data.mode ? { mode: data.mode } : {}),
        ...(data.length ? { length: data.length } : {}),
        ...(data.memory ? { memory: data.memory === 'true' } : {}),
        ...(data.web !== undefined ? { web: data.web === 'true' } : {}),
        ...(data.artifactKind !== undefined ? { artifactKind: data.artifactKind } : {}),
        ...headerControls,
      };
      if (!input.safeParse(body).success) return reply({ error: 'invalid request' }, 400);
      globalThis.__pagelm_extract_worker = join(process.cwd(), 'dist', 'modules', 'documents', 'extract_worker.js');
      let total = 0;
      for (const file of data.files) {
        const extracted = await extractDetailed(file, req.signal);
        total += extracted.text.length;
        if (total > 800000) return reply({ error: 'documents too large' }, 413);
        files.push({
          filename: file.filename,
          mime: file.mime || null,
          original: file.data,
          extracted,
        });
      }
    } catch { return reply({ error: 'invalid upload' }, 400); }
    finally { queue.finish(job); }
  } else {
    try { body = await read_body(req); } catch { return reply({ error: 'invalid request' }, 400); }
    if (body && typeof body === 'object' && !Array.isArray(body) && Object.keys(headerControls).length) {
      body = { ...headerControls, ...(body as Record<string, unknown>) };
    }
  }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid request' }, 400);
  if (req.signal.aborted) return reply({ error: 'request aborted' }, 400);
  const result = start_chat(session.token, parsed.data.q, parsed.data.chatId, files, parsed.data);
  if ('error' in result) {
    return reply({ ok: false, ...(result.code ? { code: result.code } : {}), error: result.error }, result.status);
  }
  return reply({
    ok: true,
    chatId: result.id,
    ...(result.notebookId ? { notebookId: result.notebookId } : {}),
    ...(result.temporary ? { temporary: true } : {}),
    documents: result.documents,
    stream: `/ws/chat?chatId=${result.id}&jobId=${result.job}`,
  }, 202);
}
