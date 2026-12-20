import { NextRequest, NextResponse } from 'next/server';
import { session_store } from '../auth/sessions.ts';

declare global { var __pagelm_realtime: boolean | undefined; }
let sessions: ReturnType<typeof session_store> | undefined;
export const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });

export const allowed = (req: NextRequest) => {
  try {
    const url = new URL(`${req.nextUrl.protocol}//${req.headers.get('host')}`);
    if (url.username || url.password || req.headers.get('sec-fetch-site') === 'cross-site') return false;
    const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && configured?.host !== url.host) return false;
    const origin = req.headers.get('origin');
    return !origin || origin === url.origin || (configured?.host === url.host && origin === configured.origin);
  } catch { return false; }
};

export const get_session = (req: NextRequest, create = false) => {
  const store = sessions ||= session_store();
  const token = req.cookies.get('fubelt.ss')?.value || '';
  if (store.valid(token)) return { token, fresh: false };
  const next = create ? store.create() : null;
  return next ? { token: next, fresh: true } : null;
};

export const set_session = (res: NextResponse, req: NextRequest, session: { token: string; fresh: boolean }) => {
  if (session.fresh) res.cookies.set('fubelt.ss', session.token, { httpOnly: true, sameSite: 'strict', secure: req.nextUrl.protocol === 'https:', path: '/', maxAge: 30 * 86400 });
  return res;
};

export const read_body = async (req: NextRequest): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) throw new Error('invalid body');
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 65536) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};
