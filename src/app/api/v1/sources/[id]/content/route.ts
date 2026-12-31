import { NextRequest } from 'next/server';
import { is_uuid } from '../../../../../../modules/workspace/contracts.ts';
import { read_source_original } from '../../../../../../modules/workspace/sources.ts';
import { fail, not_found, read_session } from '../../../notebooks/notebook-http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type context = { params: Promise<{ id: string }> };

const ascii_name = (filename: string) => (filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_').trim() || 'download');

// Serves the retained original as a checked attachment for the owning session only.
export async function GET(req: NextRequest, ctx: context) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  const { id } = await ctx.params;
  try {
    const file = is_uuid(id) ? read_source_original(access.owner, id) : null;
    if (!file) return not_found('source content not found');
    const type = file.mime && /^(?:application\/pdf|text\/(?:plain|markdown|csv)|image\/(?:png|jpeg|gif|webp))$/.test(file.mime) ? file.mime : 'application/octet-stream';
    return new Response(new Uint8Array(file.data), {
      status: 200,
      headers: {
        'content-type': type,
        'content-length': String(file.data.length),
        'content-disposition': `attachment; filename="${ascii_name(file.filename)}"; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, '_')}`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (err) {
    return fail(err, 'source content');
  }
}
