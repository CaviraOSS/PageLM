import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';

export const planner_db = () => {
  const db = open_db('planner.sqlite');
  db.exec(`pragma foreign_keys = on;
    create table if not exists tasks (id text primary key, owner text not null, due text not null, data text not null);
    create index if not exists tasks_owner_due on tasks(owner, due);
    create table if not exists task_files (id text primary key, task text not null references tasks(id) on delete cascade, data blob not null);
    create index if not exists task_files_task on task_files(task);
    create table if not exists study_sessions (id text primary key, owner text not null, task text not null references tasks(id) on delete cascade, data text not null, status text not null);
    create table if not exists planner_events (seq integer primary key autoincrement, owner text not null, at integer not null, data text not null);
    create index if not exists planner_events_owner on planner_events(owner, seq);
    create index if not exists planner_events_at on planner_events(at)`);
  return db;
};

export const get_attachment = (token: string, reference: string) => {
  const [, , task_id, , file_id] = reference.split('/');
  const db = new DatabaseSync(join(process.cwd(), 'storage', 'planner.sqlite'), { readOnly: true });
  try {
    const row = db.prepare('select f.data, t.data as task from task_files f join tasks t on t.id = f.task where t.owner = ? and t.id = ? and f.id = ?').get(owner_key(token), task_id, file_id);
    if (!row || !(row.data instanceof Uint8Array)) throw new Error('file not found');
    const task: unknown = JSON.parse(String(row.task));
    const metadata = z.object({ files: z.array(z.object({ id: z.string(), mimeType: z.string() })).optional() }).safeParse(task);
    const mime = metadata.success && metadata.data.files?.find(file => file.id === file_id)?.mimeType;
    if (!mime) throw new Error('file not found');
    return { mime, data: Buffer.from(row.data) };
  } finally { db.close(); }
};
