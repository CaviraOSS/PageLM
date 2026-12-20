import { NextRequest } from 'next/server';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';
import { list_notes, notes_full, notes_input, start_notes } from '../../modules/study/smartnotes.ts';
import { file_cursor } from '../../modules/db/sqlite.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const cursor = file_cursor(req.nextUrl.searchParams.get('after'));
  return cursor === false ? reply({ ok: false, error: 'invalid cursor' }, 400) : reply({ ok: true, ...list_notes(session.token, cursor) });
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = notes_input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid notes input' }, 400);
  if (notes_full(session.token)) return reply({ ok: false, error: 'storage full' }, 409);
  const id = start_notes(session.token, parsed.data);
  return id ? reply({ ok: true, noteId: id, stream: `/ws/smartnotes?noteId=${id}` }, 202) : reply({ ok: false, error: 'notes limit reached' }, 429);
}
