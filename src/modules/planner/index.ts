import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';

export const ensure_planner_schema = (db: DatabaseSync) => {
  db.exec(`pragma foreign_keys = on;
    create table if not exists tasks (id text primary key, owner text not null, due text not null, data text not null);
    create index if not exists tasks_owner_due on tasks(owner, due);
    create table if not exists task_files (id text primary key, task text not null references tasks(id) on delete cascade, data blob not null);
    create index if not exists task_files_task on task_files(task);
    create table if not exists study_sessions (id text primary key, owner text not null, task text not null references tasks(id) on delete cascade, data text not null, status text not null);
    create index if not exists study_sessions_owner_status on study_sessions(owner, status);
    create index if not exists study_sessions_active_task on study_sessions(owner, task, status);
    create table if not exists planner_events (seq integer primary key autoincrement, owner text not null, at integer not null, data text not null);
    create index if not exists planner_events_owner on planner_events(owner, seq);
    create index if not exists planner_events_at on planner_events(at);
    create table if not exists reminders (id text primary key, owner text not null, task text references tasks(id) on delete cascade, due integer not null, data text not null);
    create index if not exists reminders_due on reminders(owner, due);
    create table if not exists planner_notices (owner text not null, kind text not null, day text not null, at integer not null, primary key(owner, kind));
    create table if not exists planner_routines (
      id text primary key, owner text not null, title text not null, course text, kind text not null default 'routine',
      days_of_week text not null default '[]', date text, start_time text not null, end_time text not null,
      duration_mins integer not null, location text, active integer not null default 1, created integer not null, updated integer not null
    );
    create index if not exists planner_routines_owner on planner_routines(owner, created)`);
  return db;
};

export const planner_db = () => ensure_planner_schema(open_db('planner.sqlite'));

export const planner_stats = (db: DatabaseSync, owner: string) => {
  const row = db.prepare(`select count(*) as total, sum(json_extract(data, '$.status') = 'done') as completed,
    sum(case when json_extract(data, '$.status') = 'done' and json_extract(data, '$.updatedAt') <= due then 1 else 0 end) as on_time,
    sum(coalesce((select sum(round((julianday(json_extract(value, '$.end')) - julianday(json_extract(value, '$.start'))) * 1440, 3)) from json_each(tasks.data, '$.plan.slots')), 0)) as planned,
    sum(case when json_extract(data, '$.status') = 'done' then coalesce((select sum(round((julianday(json_extract(value, '$.end')) - julianday(json_extract(value, '$.start'))) * 1440, 3)) from json_each(tasks.data, '$.plan.slots') where json_extract(value, '$.done') = 1), 0) else 0 end) as minutes,
    avg(case when json_extract(data, '$.status') = 'done' and json_extract(data, '$.metrics.minutesSpent') > 0 then min(json_extract(data, '$.estMins') / cast(json_extract(data, '$.metrics.minutesSpent') as real), 2) end) as accuracy from tasks where owner = ?`).get(owner);
  const completed = Number(row?.completed || 0);
  return { totalTasks: Number(row?.total || 0), completedTasks: completed, totalPlannedMinutes: Number(row?.planned || 0), completedMinutes: Number(row?.minutes || 0), onTimeRatio: completed ? Number(row?.on_time || 0) / completed : 0, averageEstimateAccuracy: row?.accuracy ?? 1 };
};

export const planner_notices = (db: DatabaseSync) => {
  const mark = db.prepare('select day, at from planner_notices where owner = ? and kind = ?');
  const save = db.prepare('insert into planner_notices (owner, kind, day, at) values (?, ?, ?, ?) on conflict(owner, kind) do update set day = excluded.day, at = excluded.at');
  const insert = db.prepare('insert into planner_events (owner, at, data) values (?, ?, ?)');
  const prune = db.prepare('delete from planner_events where at < ?');
  const due = db.prepare("select id, json_extract(data, '$.title') as title, due as dueAt from tasks where owner = ? and due >= ? and due < ? order by due limit 1000");
  const tomorrow = db.prepare("select id, json_extract(data, '$.title') as title from tasks where owner = ? and json_extract(data, '$.status') = 'todo' and due >= ? and due < ? order by due limit 3");
  const tomorrow_count = db.prepare("select count(*) as n from tasks where owner = ? and json_extract(data, '$.status') = 'todo' and due >= ? and due < ?");
  const sessions = db.prepare("select count(distinct tasks.id) as n from tasks, json_each(tasks.data, '$.plan.slots') as slot where owner = ? and json_extract(tasks.data, '$.status') = 'todo' and json_extract(slot.value, '$.start') >= ? and json_extract(slot.value, '$.start') < ?");
  return (owner: string, now = Date.now()) => {
    const clock = new Date(now), hour = clock.getHours();
    if (clock.getMinutes() >= 5) return;
    const kind = hour === 8 ? 'daily.digest' : hour === 20 ? 'evening.review' : hour >= 9 && hour <= 18 ? 'break.reminder' : '';
    if (!kind) return;
    const day = [clock.getFullYear(), String(clock.getMonth() + 1).padStart(2, '0'), String(clock.getDate()).padStart(2, '0')].join('-');
    const seen = () => {
      const row = mark.get(owner, kind);
      return row && (kind === 'break.reminder' ? now - Number(row.at) <= 7200000 : row.day === day);
    };
    if (seen()) return;
    db.exec('begin immediate');
    try {
      if (seen()) { db.exec('commit'); return; }
      const start = new Date(clock); start.setHours(0, 0, 0, 0);
      const end = new Date(start); end.setDate(end.getDate() + 1);
      const after = new Date(end); after.setDate(after.getDate() + 1);
      let event: object | undefined;
      if (kind === 'daily.digest') {
        const tasks = due.all(owner, start.toISOString(), end.toISOString());
        const count = Number(sessions.get(owner, start.toISOString(), end.toISOString())?.n || 0);
        if (tasks.length) event = { type: kind, date: day, due: tasks, sessions: count, message: `Good morning! You have ${tasks.length} task${tasks.length === 1 ? '' : 's'} due today and ${count} session${count === 1 ? '' : 's'} planned.` };
      } else if (kind === 'evening.review') {
        const stats = planner_stats(db, owner), tasks = tomorrow.all(owner, end.toISOString(), after.toISOString());
        const total = Number(tomorrow_count.get(owner, end.toISOString(), after.toISOString())?.n || 0);
        event = { type: kind, date: day, stats, tomorrowTasks: tasks, message: `Today's recap: ${stats.completedTasks} tasks completed. Tomorrow you have ${total} tasks planned.` };
      } else event = { type: kind, text: 'Time for a break! Consider taking 5–10 minutes to rest your eyes and stretch.', at: clock.toISOString() };
      prune.run(now - 3600000);
      if (event) insert.run(owner, now, JSON.stringify(event));
      save.run(owner, kind, day, now);
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
  };
};

export const reminder_dispatch = (db: DatabaseSync) => {
  const check = db.prepare('select 1 from reminders where owner = ? and due <= ? limit 1');
  const due = db.prepare('select id, data from reminders where owner = ? and due <= ? order by due limit 100');
  const insert = db.prepare('insert into planner_events (owner, at, data) values (?, ?, ?)');
  const remove = db.prepare('delete from reminders where owner = ? and id = ?');
  const prune = db.prepare('delete from planner_events where at < ?');
  return (owner: string) => {
    const now = Date.now();
    if (!check.get(owner, now)) return;
    db.exec('begin immediate');
    try {
      prune.run(now - 3600000);
      for (const row of due.all(owner, now)) {
        insert.run(owner, now, JSON.stringify({ type: 'reminder', ...JSON.parse(String(row.data)) }));
        remove.run(owner, String(row.id));
      }
      db.exec('commit');
    } catch (err) { db.exec('rollback'); throw err; }
  };
};

export const get_attachment = (token: string, reference: string) => {
  const [, , task_id, , file_id] = reference.split('/');
  const db = new DatabaseSync(join(process.cwd(), 'storage', 'planner.sqlite'), { readOnly: true });
  try {
    db.exec('pragma busy_timeout = 5000');
    const row = db.prepare('select f.data, t.data as task from task_files f join tasks t on t.id = f.task where t.owner = ? and t.id = ? and f.id = ?').get(owner_key(token), task_id, file_id);
    if (!row || !(row.data instanceof Uint8Array)) throw new Error('file not found');
    const task: unknown = JSON.parse(String(row.task));
    const metadata = z.object({ files: z.array(z.object({ id: z.string(), mimeType: z.string() })).optional() }).safeParse(task);
    const mime = metadata.success && metadata.data.files?.find(file => file.id === file_id)?.mimeType;
    if (!mime) throw new Error('file not found');
    return { mime, data: Buffer.from(row.data) };
  } finally { db.close(); }
};
