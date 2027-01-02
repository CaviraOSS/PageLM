import { NextRequest } from 'next/server';
import { is_uuid } from '../../../../../../../modules/workspace/contracts.ts';
import { export_annotations_markdown } from '../../../../../../../modules/workspace/source-store.ts';
import { fail, not_found, read_session } from '../../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  if (!is_uuid(id)) return not_found('source not found');
  try {
    const exported = export_annotations_markdown(access.owner, id);
    const ascii = exported.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    return new Response(exported.markdown, {
      status: 200,
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(exported.filename).replace(/['()*]/g, '_')}`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (err) {
    return fail(err, 'annotation export');
  }
}
