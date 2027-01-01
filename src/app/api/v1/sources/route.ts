import { Readable } from 'node:stream';
import busboy from 'busboy';
import { NextRequest } from 'next/server';
import { read_body, reply } from '../../../../modules/next/http.ts';
import { realtime_jobs } from '../../../../modules/realtime/jobs.ts';
import { has_injected_html, is_uuid, WORKSPACE_LIMITS, WorkspaceError } from '../../../../modules/workspace/contracts.ts';
import { create_upload_source, list_sources, parse_import_input, import_task_file, type SourceListQuery } from '../../../../modules/workspace/sources.ts';
import { fail, parse_cursor, parse_limit, read_session, send } from '../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATES = ['pending', 'ready', 'unavailable'];
const ORIGINS = ['upload', 'legacy-chat', 'planner'];

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const url = req.nextUrl.searchParams;
    const state = url.get('state'), origin = url.get('origin'), notebookId = url.get('notebookId');
    if (state !== null && !STATES.includes(state)) throw new WorkspaceError('bad_request', 'invalid source state filter');
    if (origin !== null && !ORIGINS.includes(origin)) throw new WorkspaceError('bad_request', 'invalid source origin filter');
    if (notebookId !== null && !is_uuid(notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
    const tag = url.get('tag');
    if (tag !== null && (tag.length > 40 || !tag.trim())) throw new WorkspaceError('bad_request', 'invalid tag filter');
    const query: SourceListQuery = {
      cursor: parse_cursor(url.get('cursor')),
      limit: parse_limit(url.get('limit')),
      q: url.get('q') ?? '',
      state: state as SourceListQuery['state'],
      origin: origin as SourceListQuery['origin'],
      notebookId: notebookId ?? undefined,
      tag: tag ?? undefined,
    };
    const page = list_sources(access.owner, query);
    return send(req, access.session, { ok: true, ...page });
  } catch (err) {
    return fail(err, 'sources request');
  }
}

type upload = { filename: string; mime: string; data: Buffer; notebookId?: string; instructions?: string };

// One bounded multipart file plus optional notebookId/instructions fields, or a JSON task-file import.
const parse_multipart = (req: NextRequest): Promise<upload> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  try { parser = busboy({ headers: Object.fromEntries(req.headers), limits: { fileSize: 1048577, files: 1, fields: 2, parts: 4, fieldSize: 40001, fieldNameSize: 32 } }); }
  catch { reject(new WorkspaceError('bad_request', 'invalid multipart request')); return; }
  const fields: Record<string, string> = Object.create(null);
  let file: { filename: string; mime: string; data: Buffer } | null = null;
  let invalid = false, too_large = false;
  const stream = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
  parser.on('field', (name, value, info) => {
    if (!['notebookId', 'instructions'].includes(name) || name in fields || info.nameTruncated || info.valueTruncated) invalid = true;
    else fields[name] = value;
  });
  parser.on('file', (_name, stream, info) => {
    const chunks: Buffer[] = [];
    const filename = (info.filename || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255);
    if (!filename || file) invalid = true;
    stream.on('data', chunk => chunks.push(chunk));
    stream.on('limit', () => { too_large = true; });
    stream.on('error', () => { invalid = true; });
    stream.on('end', () => { file = { filename, mime: info.mimeType || 'application/octet-stream', data: Buffer.concat(chunks) }; });
  });
  parser.on('filesLimit', () => { invalid = true; });
  parser.on('fieldsLimit', () => { invalid = true; });
  parser.on('partsLimit', () => { invalid = true; });
  parser.on('error', () => reject(new WorkspaceError('bad_request', 'invalid multipart request')));
  stream.on('error', () => reject(new WorkspaceError('bad_request', 'upload interrupted')));
  parser.on('close', () => {
    if (too_large) { reject(new WorkspaceError('payload_too_large', 'document too large')); return; }
    if (invalid || !file) { reject(new WorkspaceError('bad_request', 'invalid upload: exactly one file is required')); return; }
    resolve({ ...file, notebookId: fields.notebookId || undefined, instructions: fields.instructions || undefined });
  });
  stream.pipe(parser);
});

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const jobs = realtime_jobs();
  const job = jobs.create(access.session.token, 'upload');
  if (!job) return reply({ ok: false, code: 'rate_limited', error: 'upload limit reached' }, 429);
  try {
    const content_type = req.headers.get('content-type')?.toLowerCase() || '';
    if (content_type.startsWith('multipart/form-data')) {
      if (!req.body) throw new WorkspaceError('bad_request', 'invalid upload');
      const uploaded = await parse_multipart(req);
      const instructions = uploaded.instructions ?? '';
      if (instructions.length > WORKSPACE_LIMITS.INSTRUCTIONS_MAX || has_injected_html(instructions)) throw new WorkspaceError('bad_request', 'invalid source instructions');
      if (uploaded.notebookId !== undefined && !is_uuid(uploaded.notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
      const source = await create_upload_source(access.owner, uploaded, {
        notebookId: uploaded.notebookId,
        instructions,
        signal: req.signal,
      });
      const { ingestWarnings = [], ...sourceData } = source;
      return send(req, access.session, { ok: true, source: { ...sourceData, ingestWarnings }, warnings: ingestWarnings }, 201);
    }
    const raw = await read_body(req);
    const input = parse_import_input(raw);
    const source = await import_task_file(access.owner, input, { signal: req.signal });
    return send(req, access.session, { ok: true, source, warnings: [] }, 201);
  } catch (err) {
    return fail(err, 'source ingest');
  } finally {
    jobs.finish(job);
  }
}
