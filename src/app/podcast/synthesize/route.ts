import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  editable_podcast_script_schema,
  podcast_config_schema,
  podcast_lengths,
  podcast_styles,
  podcasts_full,
  synthesize_podcast,
} from '../../../modules/audio/podcast.ts';
import { SpeechConfigError } from '../../../modules/audio/podcast_speech.ts';
import { generation_scope_schema } from '../../../modules/workspace/contracts.ts';
import { allowed, get_session, read_body, reply } from '../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const input = z.object({
  topic: z.string().trim().min(1).max(4000).optional(),
  title: z.string().trim().min(1).max(500).optional(),
  style: z.enum(podcast_styles).optional(),
  length: z.enum(podcast_lengths).optional(),
  scope: generation_scope_schema.optional(),
  ...podcast_config_schema.shape,
  script: editable_podcast_script_schema,
}).strict();

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  if (!globalThis.__pagelm_realtime) return reply({ ok: false, error: 'realtime server unavailable' }, 503);
  let body: unknown;
  try { body = await read_body(req); } catch { return reply({ ok: false, error: 'invalid request' }, 400); }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ ok: false, error: 'invalid script or settings' }, 400);
  if (podcasts_full(session.token)) return reply({ ok: false, error: 'storage full' }, 409);
  try {
    const topic = parsed.data.topic || parsed.data.title || parsed.data.script.title;
    const id = synthesize_podcast(session.token, topic, parsed.data.script, {
      style: parsed.data.style,
      length: parsed.data.length,
      scope: parsed.data.scope,
      language: parsed.data.language,
      hosts: parsed.data.hosts,
      speech: parsed.data.speech,
      expressionTags: parsed.data.expressionTags,
    });
    return id
      ? reply({ ok: true, pid: id, stream: `/ws/podcast?pid=${id}`, style: parsed.data.style || 'explainer', length: parsed.data.length || 'standard' }, 202)
      : reply({ ok: false, error: 'podcast limit reached' }, 429);
  } catch (err) {
    if (err instanceof SpeechConfigError || (err instanceof Error && /invalid speech|invalid voice|invalid language/.test(err.message))) {
      return reply({ ok: false, error: err.message }, 400);
    }
    throw err;
  }
}
