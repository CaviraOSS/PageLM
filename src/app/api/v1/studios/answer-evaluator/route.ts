import { Readable } from 'node:stream';
import busboy from 'busboy';
import { NextRequest } from 'next/server';
import { WorkspaceError } from '../../../../../modules/workspace/contracts.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  answer_evaluator_overview,
  delete_answer_submission,
  evaluate_answer_sheet,
  get_answer_submission,
} from '../../../../../modules/studios-suite/answer-evaluator.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_JSON_BYTES = 240000;

const read_json_body = async (req: NextRequest): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) {
    throw new WorkspaceError('bad_request', 'invalid request body');
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > MAX_JSON_BYTES) throw new WorkspaceError('payload_too_large', 'request body too large');
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new WorkspaceError('bad_request', 'invalid JSON body'); }
};

type upload = { filename: string; mime: string; data: Buffer };

const parse_multipart = (req: NextRequest): Promise<{ file: upload; fields: Record<string, string> }> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  try {
    parser = busboy({
      headers: Object.fromEntries(req.headers),
      limits: { fileSize: 1048577, files: 1, fields: 5, parts: 7, fieldSize: 80000, fieldNameSize: 32 },
    });
  } catch {
    reject(new WorkspaceError('bad_request', 'invalid multipart request'));
    return;
  }
  const fields: Record<string, string> = Object.create(null);
  let file: upload | null = null;
  let invalid = false, too_large = false;
  const stream = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
  parser.on('field', (name, value, info) => {
    if (!['rubric', 'title', 'notebookId', 'useAi'].includes(name) || name in fields || info.nameTruncated || info.valueTruncated) invalid = true;
    else fields[name] = value;
  });
  parser.on('file', (_name, fileStream, info) => {
    const chunks: Buffer[] = [];
    const filename = (info.filename || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255);
    if (!filename || file) invalid = true;
    fileStream.on('data', chunk => chunks.push(chunk));
    fileStream.on('limit', () => { too_large = true; });
    fileStream.on('error', () => { invalid = true; });
    fileStream.on('end', () => { file = { filename, mime: info.mimeType || 'application/octet-stream', data: Buffer.concat(chunks) }; });
  });
  parser.on('filesLimit', () => { invalid = true; });
  parser.on('fieldsLimit', () => { invalid = true; });
  parser.on('partsLimit', () => { invalid = true; });
  parser.on('error', () => reject(new WorkspaceError('bad_request', 'invalid multipart request')));
  stream.on('error', () => reject(new WorkspaceError('bad_request', 'upload interrupted')));
  parser.on('close', () => {
    if (too_large) { reject(new WorkspaceError('payload_too_large', 'answer sheet must be 1 MB or smaller')); return; }
    if (invalid || !file) { reject(new WorkspaceError('bad_request', 'invalid upload: exactly one answer sheet file is required')); return; }
    resolve({ file, fields });
  });
  stream.pipe(parser);
});

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const submission = get_answer_submission(access.session.token, id);
      return submission
        ? send(req, access.session, { ok: true, submission })
        : send(req, access.session, { ok: false, error: 'not found' }, 404);
    }
    return send(req, access.session, { ok: true, ...answer_evaluator_overview(access.session.token) });
  } catch (err) {
    return fail(err, 'answer evaluator');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const content_type = req.headers.get('content-type')?.toLowerCase() || '';
    let task: { title?: string; text?: string; file?: upload; rubric: unknown; notebookId?: string; useAi?: boolean };
    if (content_type.startsWith('multipart/form-data')) {
      if (!req.body) throw new WorkspaceError('bad_request', 'invalid upload');
      const { file, fields } = await parse_multipart(req);
      let rubric: unknown;
      try { rubric = JSON.parse(fields.rubric || '[]'); }
      catch { throw new WorkspaceError('bad_request', 'rubric field must be valid JSON'); }
      task = {
        title: fields.title,
        file,
        rubric,
        ...(fields.notebookId ? { notebookId: fields.notebookId } : {}),
        useAi: fields.useAi === 'true' || fields.useAi === '1',
      };
    } else {
      const body = await read_json_body(req) as Record<string, unknown>;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new WorkspaceError('bad_request', 'invalid request body');
      task = {
        title: typeof body.title === 'string' ? body.title : undefined,
        text: typeof body.text === 'string' ? body.text : undefined,
        rubric: body.rubric,
        ...(typeof body.notebookId === 'string' && body.notebookId ? { notebookId: body.notebookId } : {}),
        useAi: body.useAi === true,
      };
    }
    const evaluation = await evaluate_answer_sheet(access.session.token, task, req.signal);
    return send(req, access.session, { ok: true, evaluation }, 201);
  } catch (err) {
    return fail(err, 'answer evaluator');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_answer_submission(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
  } catch (err) {
    return fail(err, 'answer evaluator');
  }
}
