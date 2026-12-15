import * as crypto from 'node:crypto';
import { chmodSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { WebSocket } from 'ws';
import server from './server/index.ts';
import { getByCookies } from './server/sessions.ts';
import { allowed_origin } from './server/guard.ts';
import { schedule, type task, type slot } from './scheduler.ts';
import { upload } from './upload.ts';
import { suggest_task } from './planner_ai.ts';

type req = IncomingMessage & { body: unknown; params: Record<string, string>; query: Record<string, string>; session: { session: { identifier: string } } };
type res = ServerResponse & { status: (code: number) => res; json: (data: unknown) => void };
type file_meta = { id: string; taskId: string; filename: string; originalName: string; mimeType: string; size: number; uploadedAt: string };
type stored_task = task & { files?: file_meta[]; updatedAt: string };
const fields = z.object({
  title: z.string().trim().min(1).max(500),
  course: z.string().trim().max(200).optional(),
  type: z.enum(['homework', 'project', 'lab', 'essay', 'exam']).optional(),
  notes: z.string().max(10000).optional(),
  dueAt: z.iso.datetime({ offset: true }),
  estMins: z.number().int().min(1).max(100000),
  priority: z.number().int().min(1).max(5),
  status: z.enum(['todo', 'doing', 'done', 'blocked'])
}).strict();
const create_input = fields.partial().extend({ text: z.string().trim().min(1).max(10000).optional() }).strict().refine(data => data.title || data.text);
const update_input = fields.partial().strict().refine(data => Object.keys(data).length > 0);
const filter_input = z.object({ status: fields.shape.status.optional(), course: z.string().max(200).optional(), dueBefore: z.iso.datetime({ offset: true }).optional() });
const plan_input = z.object({ policy: z.object({ pomodoroMins: z.number().int().min(1).max(240).default(25), breakMins: z.number().int().min(0).max(240).default(5), maxDailyMins: z.number().int().min(1).max(840).optional(), cram: z.boolean().optional() }).strict().optional() }).strict();
const slot_input = z.object({ done: z.boolean().optional(), skip: z.boolean().optional() }).strict().refine(data => data.done !== undefined || data.skip !== undefined).refine(data => !(data.done && data.skip));
const session_input = z.object({ taskId: z.uuid(), slotId: z.string().min(1).max(200).optional() }).strict();
const stop_input = z.object({ minutesWorked: z.number().int().min(0).max(1440).default(0), completed: z.boolean().default(false) }).strict();
const owner = (req: req) => crypto.createHash('sha256').update(req.session.session.identifier).digest('hex');

export default (app: ReturnType<typeof server>) => {
  const file = join(process.cwd(), 'storage', 'planner.sqlite');
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec('pragma foreign_keys = on; create table if not exists tasks (id text primary key, owner text not null, due text not null, data text not null); create index if not exists tasks_owner_due on tasks(owner, due); create table if not exists task_files (id text primary key, task text not null references tasks(id) on delete cascade, data blob not null); create index if not exists task_files_task on task_files(task); create table if not exists study_sessions (id text primary key, owner text not null, task text not null references tasks(id) on delete cascade, data text not null, status text not null)');
  const get = db.prepare('select data from tasks where owner = ? and id = ?');
  const list = db.prepare("select data from tasks where owner = ? and (? is null or json_extract(data, '$.status') = ?) and (? is null or json_extract(data, '$.course') = ?) and (? is null or due <= ?) order by due limit 1000");
  const insert = db.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)');
  const update = db.prepare('update tasks set due = ?, data = ? where owner = ? and id = ?');
  const update_if_unchanged = db.prepare('update tasks set due = ?, data = ? where owner = ? and id = ? and data = ?');
  const remove = db.prepare('delete from tasks where owner = ? and id = ?');
  const insert_file = db.prepare('insert into task_files (id, task, data) values (?, ?, ?)');
  const remove_file = db.prepare('delete from task_files where id = ? and task = ?');
  const add_session = db.prepare('insert into study_sessions (id, owner, task, data, status) values (?, ?, ?, ?, ?)');
  const get_session = db.prepare('select data, task, status from study_sessions where id = ? and owner = ?');
  const stop_session = db.prepare("update study_sessions set data = ?, status = 'completed' where id = ? and owner = ? and status = 'active'");
  const uploads = new Set<string>();
  const generating = new Set<string>();
  const file_info = (task_id: string, file: { filename: string; mime: string; data: Buffer }): file_meta => ({ id: crypto.randomUUID(), taskId: task_id, filename: file.filename, originalName: file.filename, mimeType: file.mime, size: file.data.length, uploadedAt: new Date().toISOString() });
  const rooms = new Map<string, Set<WebSocket>>();
  const emit = (key: string, event: object) => {
    const data = JSON.stringify(event);
    for (const ws of rooms.get(key) || []) if (ws.readyState === 1) ws.send(data);
  };
  app.ws('/ws/planner', (ws: WebSocket, req: IncomingMessage) => {
    ws.on('error', () => {});
    try {
      const user = getByCookies(req.headers.cookie || '');
      if (!allowed_origin(req) || !user || !Number.isFinite(user.session.created) || Date.now() - user.session.created >= 30 * 86400000) return ws.close(1008, 'not available');
      const key = crypto.createHash('sha256').update(user.session.identifier).digest('hex');
      const room = rooms.get(key) || new Set<WebSocket>();
      if (room.size >= 3) return ws.close(1008, 'not available');
      rooms.set(key, room); room.add(ws);
      ws.on('close', () => { room.delete(ws); if (!room.size) rooms.delete(key); });
      ws.send(JSON.stringify({ type: 'ready', sid: 'default' }));
    } catch { ws.close(1008, 'not available'); }
  });
  app.post('/tasks', async (req: req, res: res) => {
    const key = owner(req);
    let body: unknown = req.body;
    let files: { filename: string; mime: string; data: Buffer }[] = [];
    if (String(req.headers['content-type'] || '').startsWith('multipart/form-data')) {
      if (uploads.size >= 4 || uploads.has(key)) return res.status(429).json({ ok: false, error: 'upload limit reached' });
      uploads.add(key);
      try { const data = await upload(req); body = { text: data.q }; files = data.files; }
      catch { return res.status(400).json({ ok: false, error: 'invalid upload' }); }
      finally { uploads.delete(key); }
    }
    const parsed = create_input.safeParse(body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid task' });
    const { text, ...data } = parsed.data;
    if (generating.size >= 4 || generating.has(key)) return res.status(429).json({ ok: false, error: 'planner busy' });
    generating.add(key);
    req.socket.setTimeout(130000);
    let suggested: Awaited<ReturnType<typeof suggest_task>>;
    try { suggested = await suggest_task({ text, ...data }); }
    finally { generating.delete(key); req.socket.setTimeout(10000); }
    if (req.aborted || res.destroyed) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const due = data.dueAt || suggested.dueAt;
    const task = { ...suggested, ...data, title: data.title || suggested.title || text?.slice(0, 500), dueAt: due ? new Date(due).toISOString() : new Date(Date.now() + 7 * 86400000).toISOString(), estMins: data.estMins || suggested.estMins || 60, priority: data.priority || suggested.priority || 3, status: data.status || 'todo', steps: suggested.steps || ['start task', 'work on it', 'review', 'complete'], id, createdAt: now, updatedAt: now, files: files.map(file => file_info(id, file)) };
    db.exec('begin');
    try {
      insert.run(task.id, key, task.dueAt, JSON.stringify(task));
      for (let i = 0; i < files.length; i++) insert_file.run(task.files[i].id, id, files[i].data);
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
    emit(key, { type: 'task.created', task });
    return res.json({ ok: true, task });
  });
  app.get('/tasks', (req: req, res: res) => {
    const parsed = filter_input.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid filter' });
    const { status = null, course = null, dueBefore } = parsed.data;
    const due = dueBefore ? new Date(dueBefore).toISOString() : null;
    const tasks = list.all(owner(req), status, status, course, course, due, due).map(row => JSON.parse(String(row.data)));
    return res.json({ ok: true, tasks });
  });
  app.get('/tasks/:id', (req: req, res: res) => {
    const row = get.get(owner(req), req.params.id);
    return row ? res.json({ ok: true, task: JSON.parse(String(row.data)) }) : res.status(404).json({ ok: false, error: 'task not found' });
  });
  app.patch('/tasks/:id', async (req: req, res: res) => {
    const parsed = update_input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid task' });
    const key = owner(req), row = get.get(key, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'task not found' });
    const previous = String(row.data);
    const task = { ...JSON.parse(previous), ...parsed.data, ...(parsed.data.dueAt ? { dueAt: new Date(parsed.data.dueAt).toISOString() } : {}) };
    if (parsed.data.title !== undefined || parsed.data.type !== undefined || parsed.data.notes !== undefined) {
      if (generating.size >= 4 || generating.has(key)) return res.status(429).json({ ok: false, error: 'planner busy' });
      generating.add(key);
      req.socket.setTimeout(130000);
      try {
        const suggestion = await suggest_task({ title: task.title, type: task.type, notes: task.notes, estMins: task.estMins });
        if (suggestion.steps) task.steps = suggestion.steps;
      } finally { generating.delete(key); req.socket.setTimeout(10000); }
      if (req.aborted || res.destroyed) return;
    }
    task.updatedAt = new Date().toISOString();
    if (!update_if_unchanged.run(task.dueAt, JSON.stringify(task), key, req.params.id, previous).changes) return res.status(409).json({ ok: false, error: 'task changed' });
    emit(key, { type: 'task.updated', task });
    return res.json({ ok: true, task });
  });
  app.delete('/tasks/:id', (req: req, res: res) => {
    if (!remove.run(owner(req), req.params.id).changes) return res.status(404).json({ ok: false, error: 'task not found' });
    emit(owner(req), { type: 'task.deleted', taskId: req.params.id });
    return res.json({ ok: true });
  });
  app.post('/tasks/:id/files', async (req: req, res: res) => {
    const key = owner(req), id = req.params.id;
    if (!get.get(key, id)) return res.status(404).json({ ok: false, error: 'task not found' });
    if (!String(req.headers['content-type'] || '').startsWith('multipart/form-data')) return res.status(400).json({ ok: false, error: 'multipart required' });
    if (uploads.size >= 4 || uploads.has(key)) return res.status(429).json({ ok: false, error: 'upload limit reached' });
    uploads.add(key);
    try {
      const { files } = await upload(req);
      if (!files.length) return res.status(400).json({ ok: false, error: 'no files uploaded' });
      const row = get.get(key, id);
      if (!row) return res.status(404).json({ ok: false, error: 'task not found' });
      const task = JSON.parse(String(row.data)) as stored_task;
      if ((task.files?.length || 0) + files.length > 8) return res.status(409).json({ ok: false, error: 'file limit reached' });
      const added = files.map(file => file_info(id, file));
      task.files = [...task.files || [], ...added];
      task.updatedAt = new Date().toISOString();
      db.exec('begin');
      try {
        for (let i = 0; i < files.length; i++) insert_file.run(added[i].id, id, files[i].data);
        update.run(task.dueAt, JSON.stringify(task), key, id);
        db.exec('commit');
      } catch (err) { db.exec('rollback'); throw err; }
      emit(key, { type: 'task.files.added', taskId: id, files: added });
      return res.json({ ok: true, files: added });
    } catch (err) {
      if (err instanceof Error && ['invalid multipart request', 'upload interrupted'].includes(err.message)) return res.status(400).json({ ok: false, error: 'invalid upload' });
      throw err;
    } finally { uploads.delete(key); }
  });
  app.delete('/tasks/:id/files/:fileId', (req: req, res: res) => {
    const key = owner(req), row = get.get(key, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'file not found' });
    const task = JSON.parse(String(row.data)) as stored_task;
    if (!task.files?.some(file => file.id === req.params.fileId)) return res.status(404).json({ ok: false, error: 'file not found' });
    task.files = task.files.filter(file => file.id !== req.params.fileId);
    task.updatedAt = new Date().toISOString();
    db.exec('begin');
    try {
      remove_file.run(req.params.fileId, req.params.id);
      update.run(task.dueAt, JSON.stringify(task), key, req.params.id);
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
    emit(key, { type: 'task.file.removed', taskId: req.params.id, fileId: req.params.fileId });
    return res.json({ ok: true });
  });
  app.post('/sessions/start', (req: req, res: res) => {
    const parsed = session_input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid session' });
    const key = owner(req), row = get.get(key, parsed.data.taskId);
    if (!row) return res.status(404).json({ ok: false, error: 'task not found' });
    const task = JSON.parse(String(row.data)) as task;
    if (parsed.data.slotId && !task.plan?.slots.some(slot => slot.id === parsed.data.slotId)) return res.status(404).json({ ok: false, error: 'slot not found' });
    const session = { id: crypto.randomUUID(), ...parsed.data, startedAt: new Date().toISOString(), status: 'active' };
    add_session.run(session.id, key, session.taskId, JSON.stringify(session), session.status);
    emit(key, { type: 'session.started', session });
    return res.json({ ok: true, session });
  });
  app.post('/sessions/:id/stop', (req: req, res: res) => {
    const parsed = stop_input.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid session' });
    const key = owner(req), row = get_session.get(req.params.id, key);
    if (!row) return res.status(404).json({ ok: false, error: 'session not found' });
    if (row.status !== 'active') return res.status(409).json({ ok: false, error: 'session already stopped' });
    const session = { ...JSON.parse(String(row.data)), ...parsed.data, endedAt: new Date().toISOString(), status: 'completed' };
    const task_row = get.get(key, String(row.task));
    if (!task_row) return res.status(404).json({ ok: false, error: 'task not found' });
    const task = JSON.parse(String(task_row.data));
    task.metrics = { ...task.metrics, sessions: (task.metrics?.sessions || 0) + 1, minutesSpent: (task.metrics?.minutesSpent || 0) + parsed.data.minutesWorked };
    if (parsed.data.completed && session.slotId) {
      const slot = task.plan?.slots.find((slot: slot) => slot.id === session.slotId);
      if (slot) slot.done = true;
    }
    task.updatedAt = session.endedAt;
    db.exec('begin');
    try {
      if (!stop_session.run(JSON.stringify(session), req.params.id, key).changes) { db.exec('rollback'); return res.status(409).json({ ok: false, error: 'session already stopped' }); }
      update.run(task.dueAt, JSON.stringify(task), key, String(row.task));
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
    emit(key, { type: 'session.ended', session });
    return res.json({ ok: true, session });
  });
  app.post('/tasks/:id/plan', (req: req, res: res) => {
    const key = owner(req), row = get.get(key, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'task not found' });
    const current = JSON.parse(String(row.data)) as task;
    const others = list.all(key, null, null, null, null, null, null).map(row => JSON.parse(String(row.data)) as task);
    const occupied = others.filter(task => task.id !== current.id).flatMap(task => task.plan?.slots || []);
    const [result] = schedule([current], { pomodoroMins: 25, breakMins: 5, maxDailyMins: 240 }, occupied);
    const planned = { ...result, updatedAt: new Date().toISOString() };
    update.run(planned.dueAt, JSON.stringify(planned), key, planned.id);
    emit(key, { type: 'plan.update', taskId: planned.id, slots: planned.plan.slots });
    return res.json({ ok: true, task: planned });
  });
  const replan = (key: string, current: task, skip?: string) => {
    if (!current.plan) return null;
    const now = Date.now();
    const preserved = current.plan.slots.filter(slot => slot.id !== skip && (slot.done || Date.parse(slot.start) >= now));
    const others = list.all(key, null, null, null, null, null, null).map(row => JSON.parse(String(row.data)) as task);
    const occupied = others.filter(task => task.id !== current.id).flatMap(task => task.plan?.slots || []);
    const used = preserved.reduce((total, slot) => total + (Date.parse(slot.end) - Date.parse(slot.start)) / 60000, 0);
    const [next] = schedule([{ ...current, estMins: Math.max(0, current.estMins - used) }], current.plan.policy, [...occupied, ...preserved]);
    return { ...current, plan: { ...next.plan, slots: [...preserved, ...next.plan.slots].sort((a, b) => a.start.localeCompare(b.start)) }, updatedAt: new Date().toISOString() };
  };
  app.post('/tasks/:id/replan', (req: req, res: res) => {
    const key = owner(req), row = get.get(key, req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'task not found' });
    const planned = replan(key, JSON.parse(String(row.data)) as task);
    if (!planned) return res.status(404).json({ ok: false, error: 'plan not found' });
    update.run(planned.dueAt, JSON.stringify(planned), key, planned.id);
    emit(key, { type: 'plan.update', taskId: planned.id, slots: planned.plan.slots });
    return res.json({ ok: true, task: planned });
  });
  app.patch('/slots/:taskId/:slotId', (req: req, res: res) => {
    const parsed = slot_input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid slot update' });
    const key = owner(req), row = get.get(key, req.params.taskId);
    if (!row) return res.status(404).json({ ok: false, error: 'task or slot not found' });
    const current = JSON.parse(String(row.data)) as task;
    const slot = current.plan?.slots.find(slot => slot.id === req.params.slotId);
    if (!slot || !current.plan) return res.status(404).json({ ok: false, error: 'task or slot not found' });
    if (parsed.data.done !== undefined) slot.done = parsed.data.done;
    const planned = parsed.data.skip ? replan(key, current, slot.id) : { ...current, updatedAt: new Date().toISOString() };
    if (!planned) return res.status(404).json({ ok: false, error: 'plan not found' });
    update.run(planned.dueAt, JSON.stringify(planned), key, current.id);
    emit(key, { type: 'slot.update', taskId: current.id, slotId: slot.id, ...parsed.data });
    return res.json({ ok: true, task: planned });
  });
  app.get('/planner/today', (req: req, res: res) => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    const tasks = list.all(owner(req), 'todo', 'todo', null, null, null, null).map(row => JSON.parse(String(row.data)) as task);
    const sessions = tasks.map(task => ({ task, slots: (task.plan?.slots || []).filter(slot => Date.parse(slot.start) >= start.getTime() && Date.parse(slot.start) < end.getTime()) }))
      .filter(session => session.slots.length).sort((a, b) => a.slots[0].start.localeCompare(b.slots[0].start));
    return res.json({ ok: true, sessions });
  });
  app.get('/planner/deadlines', (req: req, res: res) => {
    const tasks = list.all(owner(req), 'todo', 'todo', null, null, null, null).map(row => JSON.parse(String(row.data)) as task);
    const urgent: task[] = [], atRisk: task[] = [], upcoming: task[] = [];
    const now = Date.now();
    for (const task of tasks) {
      const hours = (Date.parse(task.dueAt) - now) / 3600000;
      if (hours < 24) urgent.push(task);
      else if (hours < 72 && !task.plan?.slots.some(slot => Date.parse(slot.start) >= now)) atRisk.push(task);
      else if (hours < 168) upcoming.push(task);
    }
    return res.json({ ok: true, urgent, atRisk, upcoming });
  });
  app.get('/planner/stats', (req: req, res: res) => {
    const row = db.prepare(`select count(*) as total, sum(json_extract(data, '$.status') = 'done') as completed,
      sum(case when json_extract(data, '$.status') = 'done' and json_extract(data, '$.updatedAt') <= due then 1 else 0 end) as on_time,
      sum(coalesce(json_array_length(data, '$.plan.slots'), 0) * coalesce(json_extract(data, '$.plan.policy.pomodoroMins'), 25)) as planned,
      sum(case when json_extract(data, '$.status') = 'done' then (select count(*) from json_each(tasks.data, '$.plan.slots') where json_extract(value, '$.done') = 1) * coalesce(json_extract(data, '$.plan.policy.pomodoroMins'), 25) else 0 end) as minutes,
      avg(case when json_extract(data, '$.status') = 'done' and json_extract(data, '$.metrics.minutesSpent') > 0 then min(json_extract(data, '$.estMins') / cast(json_extract(data, '$.metrics.minutesSpent') as real), 2) end) as accuracy
      from tasks where owner = ?`).get(owner(req));
    const completed = Number(row?.completed || 0);
    return res.json({ ok: true, stats: { totalTasks: Number(row?.total || 0), completedTasks: completed, totalPlannedMinutes: Number(row?.planned || 0), completedMinutes: Number(row?.minutes || 0), onTimeRatio: completed ? Number(row?.on_time || 0) / completed : 0, averageEstimateAccuracy: row?.accuracy ?? 1 } });
  });
  app.post('/planner/weekly', (req: req, res: res) => {
    const parsed = plan_input.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'invalid policy' });
    const key = owner(req);
    const tasks = list.all(key, 'todo', 'todo', null, null, null, null).map(row => JSON.parse(String(row.data)) as task);
    const settings = parsed.data.policy || { pomodoroMins: 25, breakMins: 5 };
    const policy = { ...settings, maxDailyMins: settings.maxDailyMins ?? (settings.cram ? 360 : 240) };
    const planned = schedule(tasks, policy).map(task => ({ ...task, updatedAt: new Date().toISOString() }));
    db.exec('begin');
    try {
      for (const task of planned) update.run(task.dueAt, JSON.stringify(task), key, task.id);
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
    const days: { date: string; slots: slot[] }[] = [];
    const day = new Date(); day.setHours(0, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const next = new Date(day); next.setDate(next.getDate() + 1);
      const slots = planned.flatMap(task => task.plan.slots).filter(slot => Date.parse(slot.start) >= day.getTime() && Date.parse(slot.start) < next.getTime());
      slots.sort((a, b) => a.start.localeCompare(b.start));
      const date = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
      days.push({ date, slots });
      day.setDate(day.getDate() + 1);
    }
    emit(key, { type: 'weekly.update', plan: { days } });
    return res.json({ ok: true, tasks: planned, plan: { days } });
  });
};
