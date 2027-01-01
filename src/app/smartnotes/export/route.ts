import { NextRequest, NextResponse } from 'next/server';
import { allowed, get_session, read_body, reply, set_session } from '../../../modules/next/http.ts';
import { export_request_schema, renderExportFromDocument } from '../../../modules/study/smartnotes-store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  const parsed = export_request_schema.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, error: 'invalid export payload' }, 400);
  }
  try {
    const exported = await renderExportFromDocument(parsed.data.document, parsed.data.format, {
      style: parsed.data.style,
      theme: parsed.data.theme,
      appearance: parsed.data.appearance
        ? {
            surface: parsed.data.appearance.surface,
            design: parsed.data.appearance.design,
            accent: parsed.data.appearance.accent?.toLowerCase(),
          }
        : undefined,
    });
    const res = new NextResponse(new Uint8Array(exported.bytes), {
      headers: {
        'content-type': exported.contentType,
        'content-disposition': `attachment; filename="${exported.filename}"`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    });
    return set_session(res, req, session);
  } catch {
    return reply({ ok: false, error: 'export failed' }, 500);
  }
}
