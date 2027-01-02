import { NextRequest } from 'next/server';
import { read_body } from '../../../../../../modules/next/http.ts';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import {
  clear_zotero_integration,
  get_zotero_status,
  import_zotero_file,
  parse_zotero_connection_body,
  save_zotero_integration,
  import_zotero_collection,
} from '../../../../../../modules/workspace/source-zotero.ts';
import { parse_single_file_multipart } from '../../source-route-utils.ts';
import { fail, read_session, send } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { ok: true, integration: get_zotero_status(access.owner) });
  } catch (err) {
    return fail(err, 'Zotero status');
  }
}

const format_for_filename = (filename: string): 'bibtex' | 'ris' | 'csl-json' | null => {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'bib' || ext === 'bibtex') return 'bibtex';
  if (ext === 'ris') return 'ris';
  if (ext === 'json') return 'csl-json';
  return null;
};

const mime_for_format = (format: 'bibtex' | 'ris' | 'csl-json'): string =>
  format === 'ris' ? 'application/x-research-info-systems' : format === 'csl-json' ? 'application/json' : 'application/x-bibtex';

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const contentType = req.headers.get('content-type')?.toLowerCase() || '';
    if (contentType.startsWith('multipart/form-data')) {
      const { file, fields } = await parse_single_file_multipart(req);
      if (!file) throw new WorkspaceError('bad_request', 'choose a .bib, .ris, or CSL-JSON file to import');
      const format = format_for_filename(file.filename);
      if (!format) throw new WorkspaceError('bad_request', 'Zotero file import supports .bib, .ris, or .json (CSL-JSON) files', 415);
      if (fields.notebookId && !is_uuid(fields.notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
      const source = import_zotero_file(access.owner, {
        filename: file.filename,
        mime: mime_for_format(format),
        data: file.data,
        format,
        notebookId: fields.notebookId || undefined,
        instructions: fields.instructions,
      });
      const { ingestWarnings = [], ...sourceData } = source;
      return send(req, access.session, { ok: true, source: { ...sourceData, ingestWarnings }, warnings: ingestWarnings }, 201);
    }
    const raw = await read_body(req);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid Zotero import request');
    const body = raw as Record<string, unknown>;
    if (typeof body.content === 'string') {
      if (body.content.length > 2 * 1048576) throw new WorkspaceError('payload_too_large', 'bibliography file is too large');
      const filename = typeof body.filename === 'string' ? body.filename.slice(0, 255) : 'zotero-import.bib';
      const format = body.format === 'bibtex' || body.format === 'ris' || body.format === 'csl-json'
        ? body.format
        : format_for_filename(filename) ?? 'bibtex';
      if (body.notebookId !== undefined && body.notebookId !== null && body.notebookId !== '' && (typeof body.notebookId !== 'string' || !is_uuid(body.notebookId))) {
        throw new WorkspaceError('not_found', 'notebook not found');
      }
      if (body.instructions !== undefined && typeof body.instructions !== 'string') throw new WorkspaceError('bad_request', 'invalid source instructions');
      const buffer = Buffer.from(body.content, 'utf8');
      if (buffer.length > 1048576) throw new WorkspaceError('payload_too_large', 'bibliography file is too large');
      const source = import_zotero_file(access.owner, {
        filename,
        mime: typeof body.mime === 'string' ? body.mime : mime_for_format(format),
        data: buffer,
        format,
        notebookId: typeof body.notebookId === 'string' ? body.notebookId : undefined,
        instructions: typeof body.instructions === 'string' ? body.instructions : undefined,
      });
      const { ingestWarnings = [], ...sourceData } = source;
      return send(req, access.session, { ok: true, source: { ...sourceData, ingestWarnings }, warnings: ingestWarnings }, 201);
    }
    if (body.mode === 'connect' || body.mode === 'save') {
      const connection = parse_zotero_connection_body(body);
      const integration = save_zotero_integration(access.owner, connection);
      return send(req, access.session, { ok: true, integration });
    }
    if (body.libraryId === undefined) throw new WorkspaceError('bad_request', 'provide a Zotero library id, connection details, or bibliography content');
    if (body.notebookId !== undefined && body.notebookId !== null && body.notebookId !== '' && (typeof body.notebookId !== 'string' || !is_uuid(body.notebookId))) {
      throw new WorkspaceError('not_found', 'notebook not found');
    }
    if (body.instructions !== undefined && typeof body.instructions !== 'string') throw new WorkspaceError('bad_request', 'invalid source instructions');
    const connection = parse_zotero_connection_body(body);
    if (body.apiKey !== undefined || body.collectionKey !== undefined || body.libraryId !== undefined) {
      save_zotero_integration(access.owner, connection);
    }
    const source = await import_zotero_collection(access.owner, {
      notebookId: typeof body.notebookId === 'string' ? body.notebookId : undefined,
      instructions: typeof body.instructions === 'string' ? body.instructions : undefined,
      signal: req.signal,
    });
    const { ingestWarnings = [], ...sourceData } = source;
    return send(req, access.session, { ok: true, source: { ...sourceData, ingestWarnings }, warnings: ingestWarnings }, 201);
  } catch (err) {
    return fail(err, 'Zotero import');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    return send(req, access.session, { ok: true, ...clear_zotero_integration(access.owner) });
  } catch (err) {
    return fail(err, 'Zotero disconnect');
  }
}
