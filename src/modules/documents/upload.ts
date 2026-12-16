import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import busboy from 'busboy';

type file = { filename: string; mime: string; data: Buffer };

export const parse_upload = (headers: IncomingHttpHeaders, stream: Readable): Promise<{ q: string; chatId?: string; files: file[] }> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  try { parser = busboy({ headers, limits: { fileSize: 1048576, files: 4, fields: 2, parts: 6, fieldSize: 10000, fieldNameSize: 32 } }); }
  catch { reject(new Error('invalid multipart request')); return; }
  const fields: Record<string, string> = Object.create(null), files: file[] = [];
  let invalid = false;
  parser.on('field', (name, value, info) => {
    if (!['q', 'chatId'].includes(name) || name in fields || info.nameTruncated || info.valueTruncated) invalid = true;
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
  parser.on('close', () => invalid ? reject(new Error('invalid multipart request')) : resolve({ q: fields.q || '', chatId: fields.chatId || undefined, files }));
  stream.pipe(parser);
});

export const upload = (req: IncomingMessage) => parse_upload(req.headers, req);
