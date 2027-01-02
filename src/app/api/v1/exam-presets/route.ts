import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, reply, set_session } from '../../../../modules/next/http.ts';
import { load_exam_presets, public_summary, search_presets, sort_summary, summarize_diagnostics } from '../../../../modules/study/exam-presets.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const query_schema = z.object({
  q: z.string().max(120).optional().default(''),
  category: z.string().max(100).optional().default(''),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  cursor: z.string().max(400).optional().default('')
}).strict();

const key_of = (summary: ReturnType<typeof public_summary>) => [summary.category, summary.title, summary.id] as const;
const after = (key: readonly string[], cursor: readonly string[]) => key[0] > cursor[0] || (key[0] === cursor[0] && (key[1] > cursor[1] || (key[1] === cursor[1] && key[2] > cursor[2])));

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'session limit reached' }, 503);
  const url = req.nextUrl.searchParams;
  const parsed = query_schema.safeParse({ q: url.get('q') ?? undefined, category: url.get('category') ?? undefined, limit: url.get('limit') ?? undefined, cursor: url.get('cursor') ?? undefined });
  if (!parsed.success) return reply({ ok: false, error: 'invalid_query' }, 400);
  const { q, category, limit, cursor } = parsed.data;
  let cursor_key: string[] | null = null;
  if (cursor) {
    try { cursor_key = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { return reply({ ok: false, error: 'invalid_cursor' }, 400); }
    if (!Array.isArray(cursor_key) || cursor_key.length !== 3 || !cursor_key.every(part => typeof part === 'string')) return reply({ ok: false, error: 'invalid_cursor' }, 400);
  }
  const catalog = await load_exam_presets();
  const summaries = catalog.presets.map(public_summary).sort(sort_summary);
  const matched = search_presets(summaries, q, '');
  const facets = new Map<string, number>();
  for (const summary of matched) facets.set(summary.category, (facets.get(summary.category) || 0) + 1);
  const page = search_presets(matched, '', category).filter(summary => !cursor_key || after(key_of(summary), cursor_key));
  const presets = page.slice(0, limit);
  const last = presets.length === limit && page.length > limit ? presets[presets.length - 1] : null;
  return set_session(reply({
    ok: true, presets, total: page.length,
    nextCursor: last ? Buffer.from(JSON.stringify(key_of(last))).toString('base64url') : null,
    categories: [...facets.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => a.category.localeCompare(b.category)),
    diagnostics: summarize_diagnostics(catalog.diagnostics, catalog.diagnosticsTruncated)
  }), req, session);
}
