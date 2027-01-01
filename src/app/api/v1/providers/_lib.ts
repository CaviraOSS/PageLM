import type { NextRequest, NextResponse } from 'next/server';
import { allowed, get_session, reply, set_session } from '../../../../modules/next/http.ts';
export { reply };
import { owner_key } from '../../../../modules/db/sqlite.ts';
import { sanitize_error_text } from '../../../../modules/providers/crypto.ts';

export type route_session = { token: string; fresh: boolean };

export const read_session = (req: NextRequest, create: boolean) => {
  if (!allowed(req)) return { response: reply({ success: false, message: 'forbidden' }, 403) } as const;
  const session = get_session(req, create);
  if (!session) return { response: reply({ success: false, message: 'unauthorized' }, 401) } as const;
  return { session, owner: owner_key(session.token) } as const;
};

export const admin_only = (req: NextRequest): NextResponse | null => {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  return null;
};

export const send = (req: NextRequest, session: route_session, data: unknown, status = 200): NextResponse =>
  set_session(reply({ success: true, data }, status), req, session);

export const read_json = async (req: NextRequest): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) throw new Error('invalid body');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 512 * 1024) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('invalid json');
  }
};

export const error_status = (err: unknown): number | null => {
  if (!err || typeof err !== 'object') return null;
  const status = Number((err as { status?: unknown }).status);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : null;
};

export const fail = (err: unknown, fallback = 'request failed'): NextResponse => {
  const message = sanitize_error_text(err, fallback);
  if (err instanceof Error && /invalid body|body too large|invalid json/i.test(err.message)) {
    return reply({ success: false, message: 'invalid request body' }, 400);
  }
  const status = error_status(err);
  if (status) return reply({ success: false, message }, status);
  console.error(fallback, message);
  return reply({ success: false, message }, 500);
};

export const optional_owner = (req: NextRequest, fallback = 'local') => {
  const session = get_session(req, false);
  return session ? owner_key(session.token) : fallback;
};
