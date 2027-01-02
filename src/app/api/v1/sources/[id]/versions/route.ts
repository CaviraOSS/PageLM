import { NextRequest } from 'next/server';
import { is_uuid, WorkspaceError } from '../../../../../../modules/workspace/contracts.ts';
import { update_source_version } from '../../../../../../modules/workspace/sources.ts';
import { get_source_version, list_source_versions } from '../../../../../../modules/workspace/source-store.ts';
import { parse_positive_int, parse_single_file_multipart } from '../../source-route-utils.ts';
import { fail, not_found, read_session, send } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const revision = parse_positive_int(req.nextUrl.searchParams.get('revision'));
    if (revision === false) throw new WorkspaceError('bad_request', 'invalid revision');
    if (revision !== null) {
      return send(req, access.session, { ok: true, version: get_source_version(access.owner, id, revision) });
    }
    return send(req, access.session, { ok: true, items: list_source_versions(access.owner, id) });
  } catch (err) {
    return fail(err, 'source versions');
  }
}

export async function POST(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const contentType = req.headers.get('content-type')?.toLowerCase() || '';
    if (!contentType.startsWith('multipart/form-data')) throw new WorkspaceError('bad_request', 'new source revision requires a multipart file upload');
    const { file } = await parse_single_file_multipart(req, []);
    if (!file) throw new WorkspaceError('bad_request', 'choose a replacement file');
    const source = await update_source_version(access.owner, id, file, { signal: req.signal });
    const { ingestWarnings = [], ...sourceData } = source;
    return send(req, access.session, {
      ok: true,
      source: { ...sourceData, ingestWarnings },
      warnings: ingestWarnings,
      versions: list_source_versions(access.owner, id),
    });
  } catch (err) {
    return fail(err, 'source version update');
  }
}
