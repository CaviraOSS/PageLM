import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import busboy from 'busboy';

type file = { filename: string; mime: string; data: Buffer };

export type ParsedUpload = {
  q: string;
  chatId?: string;
  notebookId?: string;
  sourceIds?: string;
  mode?: string;
  length?: string;
  memory?: string;
  web?: string;
  artifactKind?: string;
  files: file[];
};

const ALLOWED_FIELDS = new Set(['q', 'chatId', 'notebookId', 'sourceIds', 'mode', 'length', 'memory', 'web', 'artifactKind']);

export const parse_upload = (headers: IncomingHttpHeaders, stream: Readable): Promise<ParsedUpload> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  // Busboy signals size and part limits when reached, so allow one extra byte or part.
  try { parser = busboy({ headers, limits: { fileSize: 1048577, files: 4, fields: ALLOWED_FIELDS.size, parts: ALLOWED_FIELDS.size + 5, fieldSize: 40001, fieldNameSize: 32 } }); }
  catch { reject(new Error('invalid multipart request')); return; }
  const fields: Record<string, string> = Object.create(null), files: file[] = [];
  let invalid = false, size = 0;
  // Allow room for multipart headers and fields in addition to four 1 MiB files.
  stream.on('data', chunk => {
    size += chunk.length;
    if (size > 4 * 1048576 + 524288) {
      invalid = true; stream.unpipe(parser); parser.destroy(); stream.destroy(); reject(new Error('upload too large'));
    }
  });
  parser.on('field', (name, value, info) => {
    if (
      !ALLOWED_FIELDS.has(name) ||
      ((name === 'memory' || name === 'web') && value !== 'true' && value !== 'false') ||
      (name === 'sourceIds' && value.length > 2048) ||
      name in fields ||
      info.nameTruncated ||
      info.valueTruncated
    ) invalid = true;
    else fields[name] = value;
  });
  parser.on('file', (_name, stream, info) => {
    const chunks: Buffer[] = [];
    const filename = (info.filename || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255);
    if (!filename) invalid = true;
    stream.on('data', chunk => chunks.push(chunk));
    stream.on('limit', () => { invalid = true; });
    stream.on('error', () => { invalid = true; });
    stream.on('end', () => files.push({ filename, mime: info.mimeType, data: Buffer.concat(chunks) }));
  });
  parser.on('filesLimit', () => { invalid = true; });
  parser.on('fieldsLimit', () => { invalid = true; });
  parser.on('partsLimit', () => { invalid = true; });
  parser.on('error', () => reject(new Error('invalid multipart request')));
  stream.on('error', () => { parser.destroy(); reject(new Error('upload interrupted')); });
  stream.on('close', () => { if (!stream.readableEnded) { parser.destroy(); reject(new Error('upload interrupted')); } });
  parser.on('close', () => invalid ? reject(new Error('invalid multipart request')) : resolve({
    q: fields.q || '',
    chatId: fields.chatId || undefined,
    notebookId: fields.notebookId || undefined,
    sourceIds: fields.sourceIds || undefined,
    mode: fields.mode || undefined,
    length: fields.length || undefined,
    memory: fields.memory || undefined,
    web: fields.web || undefined,
    artifactKind: fields.artifactKind,
    files,
  }));
  stream.pipe(parser);
});

export const upload = (req: IncomingMessage) => parse_upload(req.headers, req);
