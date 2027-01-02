import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  editable_podcast_script_schema,
  list_podcasts,
  podcast_config_schema,
  podcast_lengths,
  podcast_styles,
  podcasts_full,
  start_podcast,
} from '../../modules/audio/podcast.ts';
import { SpeechConfigError } from '../../modules/audio/podcast_speech.ts';
import { file_cursor } from '../../modules/db/sqlite.ts';
import { generation_scope_schema } from '../../modules/workspace/contracts.ts';
import { allowed, get_session, read_body, reply } from '../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({
  topic: z.string().trim().min(1).max(4000).optional(),
  title: z.string().trim().min(1).max(4000).optional(),
  style: z.enum(podcast_styles).optional(),
  length: z.enum(podcast_lengths).optional(),
  scope: generation_scope_schema.optional(),
  ...podcast_config_schema.shape,
  mode: z.enum(['full', 'draft']).optional(),
  script: editable_podcast_script_schema.optional(),
}).strict().refine(value => value.topic || value.title || value.script);

export function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  const cursor = file_cursor(req.nextUrl.searchParams.get('after'));
  return cursor === false ? reply({ ok: false, error: 'invalid cursor' }, 400) : reply({ ok: true, ...list_podcasts(session.token, cursor) });
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'topic required' }, 400);
  if (parsed.data.mode !== 'draft' && podcasts_full(session.token)) return reply({ ok: false, error: 'storage full' }, 409);
  try {
    const id = start_podcast(session.token, parsed.data.topic || parsed.data.title || '', {
      style: parsed.data.style,
      length: parsed.data.length,
      scope: parsed.data.scope,
      language: parsed.data.language,
      hosts: parsed.data.hosts,
      speech: parsed.data.speech,
      expressionTags: parsed.data.expressionTags,
      mode: parsed.data.mode,
      ...(parsed.data.script ? { script: parsed.data.script } : {}),
    });
    return id ? reply({ ok: true, pid: id, stream: `/ws/podcast?pid=${id}`, style: parsed.data.style || 'explainer', length: parsed.data.length || 'standard' }, 202) : reply({ ok: false, error: 'podcast limit reached' }, 429);
  } catch (err) {
    if (err instanceof SpeechConfigError || (err instanceof Error && /invalid podcast settings|invalid speech|invalid voice|invalid language/.test(err.message))) {
      return reply({ ok: false, error: err.message }, 400);
    }
    throw err;
  }
}
