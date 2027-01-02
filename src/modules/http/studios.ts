import { read_generation_evidence } from '../workspace/generation-evidence.ts';
import { ZodError } from 'zod';
import { study_model } from '../ai/route.ts';
import { session_store } from '../auth/sessions.ts';
import { owner_key } from '../db/sqlite.ts';
import { clear_learning, get_profile, learning_context, record_event, save_preferences } from '../ai/learning.ts';
import { delete_report, generate_report, get_report, list_reports, report_artifact_id, report_input, save_report, type report_save_meta } from '../study/report.ts';
import { delete_video, generate_video, get_video, list_videos, video_artifact_id, save_video, video_input, type video_save_meta } from '../study/video.ts';
import { realtime_jobs } from '../realtime/jobs.ts';

let sessions: ReturnType<typeof session_store> | undefined;
const allowed = (req: Request) => {
  try {
    const url = new URL(req.url);
    if (url.username || url.password || req.headers.get('sec-fetch-site') === 'cross-site') return false;
    const host = req.headers.get('host') || url.host;
    const request_url = new URL(`${url.protocol}//${host}`);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(request_url.hostname)) {
      const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
      if (configured?.host !== request_url.host) return false;
    }
    const origin = req.headers.get('origin');
    const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
    return !origin || origin === request_url.origin || (configured?.host === request_url.host && origin === configured.origin);
  } catch { return false; }
};
const session = (req: Request) => {
  const store = sessions ||= session_store();
  const token = (req.headers.get('cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith('fubelt.ss='))?.slice(10) || '';
  return store.valid(token) ? token : null;
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const read_body = async (req: Request): Promise<unknown> => {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Error('invalid body');
  const text = await req.text();
  if (text.length > 65536) throw new Error('body too large');
  return JSON.parse(text);
};
const guard = async (req: Request, handler: (token: string, owner: string) => Promise<Response> | Response) => {
  if (!allowed(req)) return json({ ok: false, error: 'forbidden' }, 403);
  const token = session(req);
  if (!token) return json({ ok: false, error: 'unauthorized' }, 401);
  try { return await handler(token, owner_key(token)); }
  catch (err) {
    if (err instanceof ZodError) return json({ ok: false, error: 'invalid request' }, 400);
    if (err instanceof SyntaxError) return json({ ok: false, error: 'invalid request' }, 400);
    console.error('studio request failed', err);
    return json({ ok: false, error: 'request failed' }, 500);
  }
};
const body_or_400 = async (req: Request) => {
  try { return { body: await read_body(req) }; } catch { return null; }
};

export const learning_get = (req: Request) => guard(req, token => json(get_profile(token)));
export const learning_delete = (req: Request) => guard(req, async token => { await clear_learning(token); return json({ ok: true }); });
export const learning_event_post = (req: Request) => guard(req, async token => {
  const parsed = await body_or_400(req);
  if (!parsed) return json({ ok: false, error: 'invalid request' }, 400);
  const event = await record_event(token, parsed.body);
  return json({ ok: true, event });
});
export const learning_preferences_post = (req: Request) => guard(req, async token => {
  const parsed = await body_or_400(req);
  if (!parsed) return json({ ok: false, error: 'invalid request' }, 400);
  return json({ ok: true, preferences: save_preferences(token, parsed.body) });
});

export const report_get = (req: Request) => guard(req, (_token, owner) => json({ reports: list_reports(owner).map(item => ({ ...item, artifactId: report_artifact_id(owner, item.id) })) }));
export const report_post = (req: Request) => guard(req, async (token, owner) => {
  const parsed = await body_or_400(req);
  if (!parsed) return json({ ok: false, error: 'invalid request' }, 400);
  const input = report_input.parse(parsed.body);
  const queue = realtime_jobs(), job = queue.create(token, 'report');
  if (!job) return json({ ok: false, error: 'report busy' }, 429);
  try {
    const [context, evidence] = await Promise.all([
      learning_context(owner, input.topic),
      read_generation_evidence(owner, input.scope, input.topic, 'report', req.signal),
    ]);
    const report = await generate_report(input, (prompt, topic, env, history, format, signal, validate) => study_model(prompt + evidence.promptText, topic, env, history, format, signal, validate), context);
    const saved = save_report(owner, input.topic, input.kind, report, { scope: input.scope } satisfies report_save_meta);
    void record_event(token, { kind: 'report', topic: input.topic, detail: report.title }, { notebookId: saved.notebookId, eventId: saved.artifactId }).catch(() => {});
    return json({ ok: true, id: saved.id, artifactId: saved.artifactId, created: saved.created, report });
  } catch (err) {
    if (err instanceof ZodError) return json({ ok: false, error: 'invalid request' }, 400);
    return json({ ok: false, error: 'report generation failed' }, 502);
  } finally { queue.finish(job); }
});
export const report_item_get = (req: Request, id: string) => guard(req, (_token, owner) => {
  const record = /^[a-f0-9-]{36}$/i.test(id) ? get_report(owner, id) : null;
  return record ? json({ ok: true, artifactId: report_artifact_id(owner, id), ...record }) : json({ ok: false, error: 'not found' }, 404);
});
export const report_item_delete = (req: Request, id: string) => guard(req, (_token, owner) => {
  const removed = /^[a-f0-9-]{36}$/i.test(id) ? delete_report(owner, id) : false;
  return removed ? json({ ok: true }) : json({ ok: false, error: 'not found' }, 404);
});

export const video_get = (req: Request) => guard(req, (_token, owner) => json({ videos: list_videos(owner).map(item => ({ ...item, artifactId: video_artifact_id(owner, item.id) })) }));
export const video_post = (req: Request) => guard(req, async (token, owner) => {
  const parsed = await body_or_400(req);
  if (!parsed) return json({ ok: false, error: 'invalid request' }, 400);
  const input = video_input.parse(parsed.body);
  const queue = realtime_jobs(), job = queue.create(token, 'video');
  if (!job) return json({ ok: false, error: 'video busy' }, 429);
  try {
    const [context, evidence] = await Promise.all([
      learning_context(owner, input.topic),
      read_generation_evidence(owner, input.scope, input.topic, 'video', req.signal),
    ]);
    const video = await generate_video(input, (prompt, topic, env, history, format, signal, validate) => study_model(prompt + evidence.promptText, topic, env, history, format, signal, validate), context);
    const saved = save_video(owner, input.topic, video, { scope: input.scope } satisfies video_save_meta);
    void record_event(token, { kind: 'video', topic: input.topic, detail: video.title }, { notebookId: saved.notebookId, eventId: saved.artifactId }).catch(() => {});
    return json({ ok: true, id: saved.id, artifactId: saved.artifactId, created: saved.created, video });
  } catch (err) {
    if (err instanceof ZodError) return json({ ok: false, error: 'invalid request' }, 400);
    return json({ ok: false, error: 'video generation failed' }, 502);
  } finally { queue.finish(job); }
});
export const video_item_get = (req: Request, id: string) => guard(req, (_token, owner) => {
  const record = /^[a-f0-9-]{36}$/i.test(id) ? get_video(owner, id) : null;
  return record ? json({ ok: true, artifactId: video_artifact_id(owner, id), ...record }) : json({ ok: false, error: 'not found' }, 404);
});
export const video_item_delete = (req: Request, id: string) => guard(req, (_token, owner) => {
  const removed = /^[a-f0-9-]{36}$/i.test(id) ? delete_video(owner, id) : false;
  return removed ? json({ ok: true }) : json({ ok: false, error: 'not found' }, 404);
});
