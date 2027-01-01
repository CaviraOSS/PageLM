import { randomUUID } from 'node:crypto';
import { open_ecosystem_db } from '../ecosystem/db.ts';
import { execute_text, type execute_result } from './engine.ts';
import { sanitize_error_text } from './crypto.ts';
import { TASK_CATEGORIES, type task_category } from './policy.ts';

export type env = Record<string, string | undefined>;
export type queue_status = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'paused';

export type queue_job = {
  id: string;
  owner: string;
  kind: string;
  task: string;
  provider: string | null;
  model: string | null;
  prompt: string;
  prompt_preview: string;
  topic: string;
  status: queue_status;
  progress: number;
  partial: string;
  result: Omit<execute_result, 'route_reason'> & { route_reason?: string; resumed?: boolean } | null;
  error: string | null;
  attempts: number;
  max_attempts: number;
  resumable: boolean;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  finished_at: number | null;
};

export class QueueError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'QueueError';
  }
}

const controllers = new Map<string, AbortController>();
const active_jobs = new Set<string>();
const CONTROL = /[\u0000-\u001f\u007f]/;
const MAX_PROMPT = 200_000;

const clean_text = (value: unknown, max: number) => typeof value === 'string' && !CONTROL.test(value) && value.length <= max ? value : null;

const parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

const map_job = (row: Record<string, unknown>): queue_job => {
  const status = String(row.status || 'queued') as queue_status;
  const result = parse_json<queue_job['result']>(row.result_json, null);
  return {
    id: String(row.id),
    owner: String(row.owner),
    kind: String(row.kind || 'text'),
    task: String(row.task || 'chat'),
    provider: row.provider ? String(row.provider) : null,
    model: row.model ? String(row.model) : null,
    prompt: String(row.prompt || ''),
    prompt_preview: String(row.prompt || '').slice(0, 160),
    topic: String(row.topic || ''),
    status,
    progress: Number(row.progress || 0),
    partial: String(row.partial || ''),
    result,
    error: row.error ? String(row.error) : null,
    attempts: Number(row.attempts || 0),
    max_attempts: Number(row.max_attempts || 3),
    resumable: status === 'cancelled' || status === 'failed' || status === 'paused',
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
    started_at: row.started_at ? Number(row.started_at) : null,
    finished_at: row.finished_at ? Number(row.finished_at) : null
  };
};

const get_row = (id: string, owner: string) => {
  const db = open_ecosystem_db();
  try {
    return db.prepare('select * from generation_queue where id = ? and owner = ?').get(id, owner) as Record<string, unknown> | undefined;
  } finally {
    db.close();
  }
};

const touch = (id: string, fields: Record<string, unknown>, env: env = process.env) => {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const db = open_ecosystem_db(env);
  try {
    const assignment = keys.map(key => `${key} = ?`).join(', ');
    db.prepare(`update generation_queue set ${assignment} where id = ?`).run(...keys.map(key => fields[key] as never), id);
  } finally {
    db.close();
  }
};

export const enqueue_job = (input: {
  owner: string;
  task?: unknown;
  prompt?: unknown;
  topic?: unknown;
  history?: unknown;
  schema?: unknown;
  provider?: unknown;
  model?: unknown;
  options?: unknown;
}, env: env = process.env): queue_job => {
  const prompt = typeof input.prompt === 'string' ? input.prompt : '';
  if (!prompt.trim()) throw new QueueError('prompt is required');
  if (prompt.length > MAX_PROMPT || CONTROL.test(prompt)) throw new QueueError('invalid prompt');
  const topic = typeof input.topic === 'string' ? input.topic : '';
  if (topic.length > MAX_PROMPT || CONTROL.test(topic)) throw new QueueError('invalid topic');
  const task = TASK_CATEGORIES.includes(input.task as task_category) ? String(input.task) : 'chat';
  const provider = typeof input.provider === 'string' && input.provider.trim() ? input.provider.trim().slice(0, 60) : null;
  const model = typeof input.model === 'string' && input.model.trim() ? input.model.trim().slice(0, 200) : null;
  const history = Array.isArray(input.history) ? input.history.slice(0, 40) : [];
  const schema = input.schema && typeof input.schema === 'object' && !Array.isArray(input.schema) ? input.schema : null;
  const options = input.options && typeof input.options === 'object' && !Array.isArray(input.options) ? input.options as Record<string, unknown> : {};
  const maxAttempts = Math.max(1, Math.min(10, Math.floor(Number(options.max_attempts) || 3)));
  const now = Date.now();
  const id = randomUUID();
  const db = open_ecosystem_db(env);
  try {
    db.prepare(`insert into generation_queue (id, owner, kind, task, provider, model, prompt, topic, history_json, schema_json, options_json, status, progress, partial, attempts, max_attempts, created_at, updated_at)
      values (?, ?, 'text', ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, '', 0, ?, ?, ?)`)
      .run(id, input.owner.slice(0, 128), task, provider, model, prompt, topic, history.length ? JSON.stringify(history) : null, schema ? JSON.stringify(schema) : null, JSON.stringify(options).slice(0, 20000), maxAttempts, now, now);
    const row = db.prepare('select * from generation_queue where id = ?').get(id) as Record<string, unknown>;
    return map_job(row);
  } finally {
    db.close();
  }
};

export const recover_stale_jobs = (owner?: string, env: env = process.env, now = Date.now()) => {
  const db = open_ecosystem_db(env);
  try {
    const rows = db.prepare("select id, updated_at from generation_queue where status = 'running' and updated_at < ?").all(now - 10 * 60000) as Array<Record<string, unknown>>;
    let recovered = 0;
    for (const row of rows) {
      const id = String(row.id);
      if (active_jobs.has(id)) continue;
      db.prepare("update generation_queue set status = 'paused', error = 'interrupted by server restart', updated_at = ? where id = ?").run(now, id);
      recovered += 1;
    }
    void owner;
    return { recovered };
  } finally {
    db.close();
  }
};

export const list_jobs = (owner: string, query: { status?: string | null; limit?: number } = {}, env: env = process.env) => {
  recover_stale_jobs(owner, env);
  const db = open_ecosystem_db(env);
  try {
    const limit = Math.max(1, Math.min(100, Math.floor(query.limit || 50)));
    const status = query.status && ['queued', 'running', 'completed', 'failed', 'cancelled', 'paused'].includes(query.status) ? query.status : null;
    const rows = status
      ? db.prepare('select * from generation_queue where owner = ? and status = ? order by created_at desc, id desc limit ?').all(owner.slice(0, 128), status, limit)
      : db.prepare('select * from generation_queue where owner = ? order by created_at desc, id desc limit ?').all(owner.slice(0, 128), limit);
    const counts = db.prepare('select status, count(*) as n from generation_queue where owner = ? group by status').all(owner.slice(0, 128)) as Array<Record<string, unknown>>;
    return {
      jobs: (rows as Array<Record<string, unknown>>).map(map_job),
      counts: Object.fromEntries(counts.map(row => [String(row.status), Number(row.n || 0)])),
      generated_at: Date.now()
    };
  } finally {
    db.close();
  }
};

export const get_job = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner);
  if (!row) return null;
  return map_job(row);
};

export const cancel_job = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner);
  if (!row) throw new QueueError('queue job not found', 404);
  const status = String(row.status);
  if (status === 'completed') throw new QueueError('job already completed', 409);
  if (status === 'cancelled') return map_job(row);
  const now = Date.now();
  if (status === 'queued' || status === 'paused') {
    touch(id, { status: 'cancelled', cancel_requested: 1, error: 'cancelled', finished_at: now, updated_at: now }, env);
  } else {
    touch(id, { cancel_requested: 1, status: 'cancelled', error: 'cancelled', finished_at: now, updated_at: now }, env);
    controllers.get(id)?.abort();
  }
  const updated = get_row(id, owner);
  return updated ? map_job(updated) : null;
};

export const retry_job = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner);
  if (!row) throw new QueueError('queue job not found', 404);
  if (['queued', 'running'].includes(String(row.status))) throw new QueueError('job is already active', 409);
  const now = Date.now();
  touch(id, { status: 'queued', attempts: 0, progress: 0, partial: '', result_json: null, error: null, cancel_requested: 0, resume_from_partial: 0, started_at: null, finished_at: null, updated_at: now }, env);
  return map_job(get_row(id, owner) as Record<string, unknown>);
};

export const resume_job = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner);
  if (!row) throw new QueueError('queue job not found', 404);
  const status = String(row.status);
  if (!['cancelled', 'failed', 'paused'].includes(status)) throw new QueueError('job is not resumable', 409);
  const partial = String(row.partial || '');
  const now = Date.now();
  touch(id, { status: 'queued', error: null, cancel_requested: 0, resume_from_partial: partial.trim() ? 1 : 0, finished_at: null, progress: partial.trim() ? 0.4 : Number(row.progress || 0), updated_at: now }, env);
  return map_job(get_row(id, owner) as Record<string, unknown>);
};

export const delete_job = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner);
  if (!row) throw new QueueError('queue job not found', 404);
  if (String(row.status) === 'running') throw new QueueError('cancel the job before deleting it', 409);
  const db = open_ecosystem_db(env);
  try {
    db.prepare('delete from generation_queue where id = ? and owner = ?').run(id, owner.slice(0, 128));
  } finally {
    db.close();
  }
  return { deleted: true, id };
};

const run_job = async (id: string, env: env = process.env, externalSignal?: AbortSignal): Promise<queue_job | null> => {
  if (active_jobs.has(id)) return null;
  active_jobs.add(id);
  const claimDb = open_ecosystem_db(env);
  let row: Record<string, unknown> | undefined;
  try {
    row = claimDb.prepare('select * from generation_queue where id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row || String(row.status) !== 'queued') return row ? map_job(row) : null;
    const now = Date.now();
    const claimed = claimDb.prepare("update generation_queue set status = 'running', started_at = ?, updated_at = ?, progress = 0.05, error = null where id = ? and status = 'queued'").run(now, now, id);
    if (Number(claimed.changes || 0) !== 1) return get_row(id, String(row.owner)) ? map_job(get_row(id, String(row.owner)) as Record<string, unknown>) : null;
  } catch (err) {
    active_jobs.delete(id);
    throw err;
  } finally {
    claimDb.close();
  }
  const owner = String(row.owner);
  const task = (TASK_CATEGORIES.includes(String(row.task) as task_category) ? String(row.task) : 'chat') as task_category;
  const prompt = String(row.prompt || '');
  const originalTopic = String(row.topic || '');
  const history = parse_json<{ role: string; content: string }[]>(row.history_json, []);
  const schema = parse_json<Record<string, unknown> | undefined>(row.schema_json, undefined);
  const provider = row.provider ? String(row.provider) : undefined;
  const model = row.model ? String(row.model) : undefined;
  const resuming = Number(row.resume_from_partial || 0) === 1 && String(row.partial || '').trim().length > 0;
  const prefix = resuming ? String(row.partial || '') : '';
  const controller = new AbortController();
  controllers.set(id, controller);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  if (externalSignal?.aborted) controller.abort();
  let buffer = prefix;
  let lastCheckpoint = 0;
  let lastCheckpointLength = buffer.length;
  const checkpoint = (force = false) => {
    const now = Date.now();
    if (!force && now - lastCheckpoint < 300 && buffer.length - lastCheckpointLength < 400) return;
    lastCheckpoint = now;
    lastCheckpointLength = buffer.length;
    try {
      touch(id, { partial: buffer.slice(-MAX_PROMPT), progress: Math.min(0.95, 0.25 + Math.min(0.65, buffer.length / 4000)), updated_at: now }, env);
    } catch { /* progress checkpoints are best-effort */ }
  };
  if (resuming) {
    checkpoint(true);
  } else {
    touch(id, { partial: '', progress: 0.1, updated_at: Date.now() }, env);
  }
  try {
    const continuationPrompt = resuming
      ? `Original request:\n${originalTopic}\n\nExisting partial response:\n${prefix.slice(-12000)}\n\nContinue the response directly from where it stopped. Output only the continuation without repeating the existing text.`
      : originalTopic;
    const result = await execute_text({
      owner,
      task,
      prompt,
      topic: continuationPrompt,
      history,
      schema,
      provider,
      model,
      env,
      signal: controller.signal,
      on_token: token => {
        buffer += token;
        checkpoint();
      }
    });
    const content = resuming
      ? `${prefix}${result.content.startsWith(prefix) ? result.content.slice(prefix.length) : result.content}`
      : result.content;
    const latest = get_row(id, owner);
    const cancelled = controller.signal.aborted || Number(latest?.cancel_requested || 0) === 1 || String(latest?.status) === 'cancelled';
    const finished = Date.now();
    if (cancelled) {
      touch(id, { status: 'cancelled', partial: content.slice(-MAX_PROMPT), error: 'cancelled', finished_at: finished, updated_at: finished }, env);
      return get_job(id, owner, env);
    }
    const stored: queue_job['result'] = {
      ...result,
      content,
      route_reason: result.route_reason,
      resumed: resuming
    };
    touch(id, {
      status: 'completed',
      progress: 1,
      partial: '',
      result_json: JSON.stringify(stored),
      error: null,
      cancel_requested: 0,
      finished_at: finished,
      updated_at: finished
    }, env);
    return get_job(id, owner, env);
  } catch (err) {
    const latest = get_row(id, owner);
    const cancelled = controller.signal.aborted || Number(latest?.cancel_requested || 0) === 1 || String(latest?.status) === 'cancelled';
    const finished = Date.now();
    const message = cancelled ? 'cancelled' : sanitize_error_text(err, 'generation failed');
    touch(id, {
      status: cancelled ? 'cancelled' : 'failed',
      partial: buffer.slice(-MAX_PROMPT),
      error: message,
      finished_at: finished,
      updated_at: finished,
      progress: cancelled ? Math.max(0.1, Number(latest?.progress || 0)) : 0.1
    }, env);
    return get_job(id, owner, env);
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
    controllers.delete(id);
    active_jobs.delete(id);
  }
};

export const process_queue = async (options: { owner?: string; env?: env; limit?: number; signal?: AbortSignal } = {}) => {
  const env = options.env ?? process.env;
  recover_stale_jobs(options.owner, env);
  const limit = Math.max(1, Math.min(20, Math.floor(options.limit || 4)));
  const processed: queue_job[] = [];
  for (let index = 0; index < limit; index += 1) {
    if (options.signal?.aborted) break;
    const db = open_ecosystem_db(env);
    let next: Record<string, unknown> | undefined;
    try {
      next = (options.owner
        ? db.prepare("select id, owner from generation_queue where owner = ? and status = 'queued' order by created_at asc, id asc limit 1").get(options.owner.slice(0, 128))
        : db.prepare("select id, owner from generation_queue where status = 'queued' order by created_at asc, id asc limit 1").get()) as Record<string, unknown> | undefined;
    } finally {
      db.close();
    }
    if (!next) break;
    const id = String(next.id);
    if (active_jobs.has(id)) break;
    try {
      const job = await run_job(id, env, options.signal);
      if (job) processed.push(job);
      else break;
    } catch (err) {
      const message = sanitize_error_text(err, 'queue processing failed');
      touch(id, { status: 'failed', error: message, finished_at: Date.now(), updated_at: Date.now() }, env);
      processed.push(map_job(get_row(id, String(next.owner)) as Record<string, unknown>));
    }
  }
  return {
    processed: processed.length,
    jobs: processed,
    generated_at: Date.now()
  };
};

export const kick_queue = (owner: string, env: env = process.env) => {
  queueMicrotask(() => {
    void process_queue({ owner, env, limit: 4 }).catch(err => {
      console.error('queue background processing failed', sanitize_error_text(err));
    });
  });
};
