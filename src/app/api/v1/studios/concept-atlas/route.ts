import { NextRequest } from 'next/server';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import { build_concept_atlas, concept_atlas_detail } from '../../../../../modules/studios-suite/concept-atlas.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const atlas = build_concept_atlas(access.session.token);
    const concept = req.nextUrl.searchParams.get('concept');
    const detail = concept ? concept_atlas_detail(access.session.token, concept) : null;
    return send(req, access.session, { ok: true, atlas, ...(detail ? { detail } : {}) });
  } catch (err) {
    return fail(err, 'concept atlas');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const atlas = build_concept_atlas(access.session.token);
    return send(req, access.session, { ok: true, atlas });
  } catch (err) {
    return fail(err, 'concept atlas');
  }
}
