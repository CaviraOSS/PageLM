import { NextRequest, NextResponse } from 'next/server';
import { set_session } from '../../../../../modules/next/http.ts';
import { fail, not_found, read_session, send } from '../../notebooks/notebook-http.ts';

export { fail, not_found, read_session, send };

export async function read_visual_json(req: NextRequest, maxBytes = 4 * 1048576): Promise<unknown> {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) {
    throw new Error('invalid body');
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > maxBytes) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function file_response(
  req: NextRequest,
  session: { token: string; fresh: boolean },
  payload: { filename: string; contentType: string; body: Buffer | string },
): NextResponse {
  const safeName = payload.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const bodyInit: BodyInit = typeof payload.body === 'string' ? payload.body : new Uint8Array(payload.body);
  const res = new NextResponse(bodyInit, {
    status: 200,
    headers: {
      'content-type': payload.contentType,
      'content-disposition': 'attachment; filename="' + safeName + '"',
      'cache-control': 'no-store',
    },
  });
  return set_session(res, req, session);
}
