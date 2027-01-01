import { Readable } from 'node:stream';
import busboy from 'busboy';
import type { NextRequest } from 'next/server';
import { WorkspaceError } from '../../../../modules/workspace/contracts.ts';

export type MultipartFile = { filename: string; mime: string; data: Buffer };

export const parse_single_file_multipart = (
  req: NextRequest,
  allowedFields: readonly string[] = ['notebookId', 'instructions']
): Promise<{ file: MultipartFile | null; fields: Record<string, string> }> => new Promise((resolve, reject) => {
  let parser: ReturnType<typeof busboy>;
  try {
    parser = busboy({
      headers: Object.fromEntries(req.headers),
      limits: { fileSize: 1048577, files: 1, fields: Math.max(1, allowedFields.length + 1), parts: allowedFields.length + 3, fieldSize: 40001, fieldNameSize: 32 },
    });
  } catch {
    reject(new WorkspaceError('bad_request', 'invalid multipart request'));
    return;
  }
  const fields: Record<string, string> = Object.create(null);
  let file: MultipartFile | null = null;
  let invalid = false;
  let tooLarge = false;
  if (!req.body) {
    reject(new WorkspaceError('bad_request', 'invalid upload'));
    return;
  }
  const stream = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
  parser.on('field', (name, value, info) => {
    if (!allowedFields.includes(name) || name in fields || info.nameTruncated || info.valueTruncated) invalid = true;
    else fields[name] = value;
  });
  parser.on('file', (_name, fileStream, info) => {
    const chunks: Buffer[] = [];
    const filename = (info.filename || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255);
    if (!filename || file) invalid = true;
    fileStream.on('data', chunk => chunks.push(chunk));
    fileStream.on('limit', () => { tooLarge = true; });
    fileStream.on('error', () => { invalid = true; });
    fileStream.on('end', () => {
      file = { filename, mime: info.mimeType || 'application/octet-stream', data: Buffer.concat(chunks) };
    });
  });
  parser.on('filesLimit', () => { invalid = true; });
  parser.on('fieldsLimit', () => { invalid = true; });
  parser.on('partsLimit', () => { invalid = true; });
  parser.on('error', () => reject(new WorkspaceError('bad_request', 'invalid multipart request')));
  stream.on('error', () => reject(new WorkspaceError('bad_request', 'upload interrupted')));
  parser.on('close', () => {
    if (tooLarge) { reject(new WorkspaceError('payload_too_large', 'document too large')); return; }
    if (invalid) { reject(new WorkspaceError('bad_request', 'invalid upload: exactly one file is required')); return; }
    resolve({ file, fields });
  });
  stream.pipe(parser);
});

export const parse_bool = (raw: string | null): boolean => raw === '1' || raw === 'true';

export const parse_positive_int = (raw: string | null): number | null | false => {
  if (raw === null || raw === '') return null;
  if (!/^[1-9]\d{0,6}$/.test(raw)) return false;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num >= 1 ? num : false;
};
