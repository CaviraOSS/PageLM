import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { get_profile } from '../ai/learning.ts';
import { list_cards } from '../study/flashcards.ts';
import { allocate_subject_budgets, normalize_time, reschedule_missed, schedule, window_minutes, type policy, type slot, type task } from './scheduler.ts';
import { build_planner_ics, parse_timetable, routine_occurrence_slots, type planner_routine, type routine_input, type routine_kind } from './timetable.ts';
import { planner_stats } from './index.ts';

const DAY = 86400000;
const MAX_ROUTINES = 500;

export type smart_task = task & {
  title?: string;
  course?: string;
  type?: string;
  notes?: string;
  steps?: string[];
  files?: unknown[];
  createdAt?: string;
  updatedAt: string;
  metrics?: { sessions?: number; minutesSpent?: number };
  revisionSource?: string;
  revision?: boolean;
  revisionReason?: string;
  revisionDueCards?: number;
  plan?: { slots: slot[]; policy: policy; lastPlannedAt: string; unscheduledMins?: number };
};

export const default_policy = (): policy => ({ pomodoroMins: 25, breakMins: 5, maxDailyMins: 240 });

const emit = (store: DatabaseSync, owner: string, event: object) => {
  store.prepare('delete from planner_events where at < ?').run(Date.now() - 3600000);
  store.prepare('insert into planner_events (owner, at, data) values (?, ?, ?)').run(owner, Date.now(), JSON.stringify(event));
};

export const list_task_records = (store: DatabaseSync, owner: string): smart_task[] =>
  store.prepare('select data from tasks where owner = ? order by due limit 1000').all(owner).map(row => JSON.parse(String(row.data)) as smart_task);

const save_task_record = (store: DatabaseSync, owner: string, value: smart_task) =>
  store.prepare('update tasks set due = ?, data = ? where owner = ? and id = ?').run(value.dueAt, JSON.stringify(value), owner, value.id);

const insert_task_record = (store: DatabaseSync, owner: string, value: smart_task) =>
  store.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)').run(value.id, owner, value.dueAt, JSON.stringify(value));

const map_routine_row = (row: Record<string, unknown>): planner_routine => {
  let days: number[] = [];
  try {
    const parsed = JSON.parse(String(row.days_of_week || '[]'));
    if (Array.isArray(parsed)) days = parsed.map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 7);
  } catch { /* ignore malformed row */ }
  return {
    id: String(row.id), title: String(row.title), course: row.course === null || row.course === undefined ? null : String(row.course),
    kind: row.kind === 'class' ? 'class' : 'routine', daysOfWeek: days,
    date: row.date === null || row.date === undefined ? null : String(row.date),
    startTime: String(row.start_time), endTime: String(row.end_time), durationMins: Number(row.duration_mins),
    location: row.location === null || row.location === undefined ? null : String(row.location),
    active: Number(row.active) !== 0, createdAt: Number(row.created), updatedAt: Number(row.updated)
  };
};

export const list_routines = (store: DatabaseSync, owner: string): planner_routine[] =>
  store.prepare('select * from planner_routines where owner = ? order by created, title').all(owner).map(map_routine_row);

const routine_fields = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1).max(200),
  course: z.string().trim().max(120).nullable().optional(),
  kind: z.enum(['routine', 'class']).optional(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  startTime: z.string().trim().min(1).max(10),
  endTime: z.string().trim().min(1).max(10).optional(),
  durationMins: z.number().int().min(5).max(1440).optional(),
  location: z.string().trim().max(120).nullable().optional(),
  active: z.boolean().optional()
}).strict();

const normalize_routine_input = (raw: z.infer<typeof routine_fields>): Omit<planner_routine, 'id' | 'createdAt' | 'updatedAt'> | { error: string } => {
  const startTime = normalize_time(raw.startTime);
  if (!startTime) return { error: 'invalid start time' };
  let endTime = raw.endTime ? normalize_time(raw.endTime) : null;
  if (!endTime && raw.durationMins) {
    const [hours, mins] = startTime.split(':').map(Number);
    const total = Math.min(24 * 60 - 1, hours * 60 + mins + raw.durationMins);
    endTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  if (!endTime) return { error: 'end time or duration required' };
  const minutes = window_minutes(startTime, endTime);
  if (!minutes) return { error: 'end time must be after start time' };
  const date = raw.date ?? null;
  if (date) {
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return { error: 'invalid date' };
  }
  const daysOfWeek = raw.date ? [] : [...new Set(raw.daysOfWeek ?? [])].sort((a, b) => a - b);
  if (!date && !daysOfWeek.length) return { error: 'choose at least one weekday or a specific date' };
  return {
    title: raw.title.slice(0, 200), course: raw.course ? raw.course.slice(0, 120) : null,
    kind: (raw.kind ?? 'routine') as routine_kind, daysOfWeek, date, startTime, endTime, durationMins: minutes,
    location: raw.location ? raw.location.slice(0, 120) : null, active: raw.active ?? true
  };
};

export const save_routine = (store: DatabaseSync, owner: string, raw: unknown) => {
  const parsed = routine_fields.safeParse(raw);
  if (!parsed.success) throw new Error('invalid routine');
  const normalized = normalize_routine_input(parsed.data);
  if ('error' in normalized) throw new Error(normalized.error);
  const now = Date.now();
  store.exec('begin immediate');
  try {
    if (parsed.data.id) {
      const existing = store.prepare('select 1 from planner_routines where owner = ? and id = ?').get(owner, parsed.data.id);
      if (!existing) { store.exec('commit'); return null; }
      store.prepare(`update planner_routines set title = ?, course = ?, kind = ?, days_of_week = ?, date = ?, start_time = ?, end_time = ?,
        duration_mins = ?, location = ?, active = ?, updated = ? where owner = ? and id = ?`)
        .run(normalized.title, normalized.course, normalized.kind, JSON.stringify(normalized.daysOfWeek), normalized.date, normalized.startTime,
          normalized.endTime, normalized.durationMins, normalized.location, normalized.active ? 1 : 0, now, owner, parsed.data.id);
      emit(store, owner, { type: 'routines.updated', routineId: parsed.data.id });
      store.exec('commit');
      return list_routines(store, owner).find(item => item.id === parsed.data.id) || null;
    }
    if (list_routines(store, owner).length >= MAX_ROUTINES) throw new Error('routine limit reached');
    const routine: planner_routine = { id: randomUUID(), ...normalized, createdAt: now, updatedAt: now };
    store.prepare(`insert into planner_routines (id, owner, title, course, kind, days_of_week, date, start_time, end_time, duration_mins, location, active, created, updated)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(routine.id, owner, routine.title, routine.course, routine.kind, JSON.stringify(routine.daysOfWeek), routine.date, routine.startTime, routine.endTime, routine.durationMins, routine.location, routine.active ? 1 : 0, routine.createdAt, routine.updatedAt);
    emit(store, owner, { type: 'routines.updated', routineId: routine.id });
    store.exec('commit');
    return routine;
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
};

export const delete_routine = (store: DatabaseSync, owner: string, id: unknown) => {
  if (typeof id !== 'string' || !z.uuid().safeParse(id).success) throw new Error('invalid routine id');
  store.exec('begin immediate');
  try {
    const changed = Number(store.prepare('delete from planner_routines where owner = ? and id = ?').run(owner, id).changes) > 0;
    if (changed) emit(store, owner, { type: 'routines.updated', routineId: id });
    store.exec('commit');
    return { removed: changed, routines: list_routines(store, owner) };
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
};

export const toggle_routine = (store: DatabaseSync, owner: string, id: unknown) => {
  if (typeof id !== 'string' || !z.uuid().safeParse(id).success) throw new Error('invalid routine id');
  store.exec('begin immediate');
  try {
    const row = store.prepare('select active from planner_routines where owner = ? and id = ?').get(owner, id);
    if (!row) { store.exec('commit'); return null; }
    const active = Number(row.active) === 0 ? 1 : 0;
    store.prepare('update planner_routines set active = ?, updated = ? where owner = ? and id = ?').run(active, Date.now(), owner, id);
    emit(store, owner, { type: 'routines.updated', routineId: id });
    store.exec('commit');
    return list_routines(store, owner).find(item => item.id === id) || null;
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
};

export const import_timetable = (store: DatabaseSync, owner: string, raw: unknown) => {
  const parsed = z.object({ content: z.string().min(1).max(60000), filename: z.string().max(200).optional(), kind: z.enum(['routine', 'class']).optional() }).strict().safeParse(raw);
  if (!parsed.success) throw new Error('invalid timetable');
  const result = parse_timetable(parsed.data.content, parsed.data.filename || '');
  const existing = list_routines(store, owner);
  const signature = (routine: { title: string; date: string | null; daysOfWeek: number[]; startTime: string; endTime: string }) =>
    `${routine.title.toLowerCase()}|${routine.date || routine.daysOfWeek.join(',')}|${routine.startTime}|${routine.endTime}`;
  const seen = new Set(existing.map(signature));
  const created: planner_routine[] = [];
  const skipped: string[] = [];
  if (existing.length + result.entries.length > MAX_ROUTINES) throw new Error('routine limit reached');
  store.exec('begin immediate');
  try {
    const now = Date.now();
    for (const [index, entry] of result.entries.entries()) {
      const parsedEntry = routine_fields.safeParse({
        ...entry, kind: entry.kind || parsed.data.kind || 'class'
      });
      if (!parsedEntry.success) { skipped.push(`Row ${index + 1}: invalid fields`); continue; }
      const normalized = normalize_routine_input(parsedEntry.data);
      if ('error' in normalized) { skipped.push(`Row ${index + 1}: ${normalized.error}`); continue; }
      const key = signature(normalized);
      if (seen.has(key)) { skipped.push(`Row ${index + 1}: duplicate`); continue; }
      seen.add(key);
      const routine: planner_routine = { id: randomUUID(), ...normalized, createdAt: now + created.length, updatedAt: now + created.length };
      store.prepare(`insert into planner_routines (id, owner, title, course, kind, days_of_week, date, start_time, end_time, duration_mins, location, active, created, updated)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(routine.id, owner, routine.title, routine.course, routine.kind, JSON.stringify(routine.daysOfWeek), routine.date, routine.startTime, routine.endTime, routine.durationMins, routine.location, 1, routine.createdAt, routine.updatedAt);
      created.push(routine);
    }
    store.exec('commit');
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
  if (created.length) emit(store, owner, { type: 'routines.updated', imported: created.length });
  return { imported: created.length, skipped: skipped.length, skippedReasons: skipped.slice(0, 10), routines: list_routines(store, owner), warnings: result.warnings, format: result.format };
};

const local_day = (ms: number) => {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const end_of_today = (now: Date) => {
  const end = new Date(now); end.setHours(23, 0, 0, 0);
  if (end.getTime() <= now.getTime() + 3600000) end.setDate(end.getDate() + 1);
  return end.toISOString();
};

export const reschedule_all_missed = (store: DatabaseSync, owner: string, now = new Date()) => {
  const tasks = list_task_records(store, owner);
  const routines = routine_occurrence_slots(list_routines(store, owner), now, 14);
  const result = reschedule_missed(tasks, default_policy(), now, routines);
  store.exec('begin immediate');
  try {
    for (const change of result.changes) {
      const task = result.tasks.find(item => item.id === change.taskId);
      if (task) {
        save_task_record(store, owner, task as smart_task);
        emit(store, owner, { type: 'task.updated', task });
      }
    }
    if (result.changes.length) emit(store, owner, { type: 'weekly.update', plan: { rescheduled: result.changes.length } });
    store.exec('commit');
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
  return { rescheduled: result.changes.length, changes: result.changes, tasks: result.tasks };
};

export type revision_candidate = {
  sourceKey: string; kind: 'flashcards' | 'weak_topic' | 'retention'; topic: string;
  title: string; estMins: number; reason: string; dueCards: number;
};

export const revision_candidates = (token: string, now = Date.now()): { candidates: revision_candidate[]; dueCards: number; weakTopics: string[] } => {
  const cards = list_cards(token, now).filter(card => card.due === null || card.due <= now);
  const dueByTag = new Map<string, { topic: string; count: number }>();
  for (const card of cards) {
    const topic = (card.tag || 'General').trim() || 'General';
    const key = topic.toLowerCase();
    const entry = dueByTag.get(key) || { topic, count: 0 };
    entry.count += 1;
    dueByTag.set(key, entry);
  }
  const candidates: revision_candidate[] = [];
  for (const [key, entry] of [...dueByTag.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 8)) {
    candidates.push({
      sourceKey: `flashcards:${key}`, kind: 'flashcards', topic: entry.topic,
      title: `Review flashcards · ${entry.topic}`.slice(0, 500),
      estMins: Math.max(5, Math.min(45, Math.ceil(entry.count * 1.5))),
      reason: `${entry.count} FSRS card${entry.count === 1 ? '' : 's'} due`, dueCards: entry.count
    });
  }
  const profile = get_profile(token);
  const report = profile.intelligence;
  const weakTopics: string[] = [];
  const seen = new Set(dueByTag.keys());
  for (const topic of report.topics) {
    if (topic.evidence < 1) continue;
    const weak_accuracy = topic.attempts > 0 && topic.accuracy < 0.7;
    const weak_retention = topic.retention !== null && topic.reviewedCards >= 2 && topic.retention < 0.72;
    if (!weak_accuracy && !weak_retention) continue;
    weakTopics.push(topic.topic);
    if (seen.has(topic.key)) continue;
    seen.add(topic.key);
    candidates.push({
      sourceKey: `weak:${topic.key}`, kind: weak_accuracy ? 'weak_topic' : 'retention', topic: topic.topic,
      title: weak_accuracy ? `Revise weak topic · ${topic.topic}`.slice(0, 500) : `Refresh memory curve · ${topic.topic}`.slice(0, 500),
      estMins: weak_accuracy && topic.accuracy < 0.5 ? 25 : 15,
      reason: weak_accuracy ? `${Math.round(topic.accuracy * 100)}% accuracy needs review` : `Retention is ${Math.round((topic.retention || 0) * 100)}%`,
      dueCards: topic.dueCards
    });
  }
  for (const item of report.retention) {
    if (item.retention === null || item.retention >= 0.72 || item.reviewedCards < 2) continue;
    const key = item.topic.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    weakTopics.push(item.topic);
    candidates.push({
      sourceKey: `retention:${key}`, kind: 'retention', topic: item.topic,
      title: `Refresh memory curve · ${item.topic}`.slice(0, 500),
      estMins: 15, reason: `Forgetting curve retention is ${Math.round(item.retention * 100)}%`, dueCards: item.dueCards
    });
  }
  return { candidates: candidates.slice(0, 12), dueCards: cards.length, weakTopics: [...new Set(weakTopics)].slice(0, 8) };
};

export const sync_revisions = (store: DatabaseSync, token: string, owner: string, now = new Date()) => {
  const nowMs = now.getTime();
  const dueAt = end_of_today(now);
  const { candidates, dueCards } = revision_candidates(token, nowMs);
  const tasks = list_task_records(store, owner);
  const bySource = new Map<string, smart_task>();
  for (const task of tasks) if (task.revisionSource) bySource.set(task.revisionSource, task);
  const created: smart_task[] = [];
  const updated: smart_task[] = [];
  const skipped: string[] = [];
  let count = tasks.length;
  const routines = routine_occurrence_slots(list_routines(store, owner), now, 14);
  const affected: smart_task[] = [];
  store.exec('begin immediate');
  try {
    for (const candidate of candidates) {
      const existing = bySource.get(candidate.sourceKey);
      if (existing && existing.status !== 'done') {
        const next: smart_task = {
          ...existing, title: candidate.title, estMins: Math.max(existing.estMins || 0, candidate.estMins),
          dueAt: Number.isFinite(Date.parse(existing.dueAt)) && Date.parse(existing.dueAt) > nowMs ? existing.dueAt : dueAt,
          notes: `Auto-scheduled from FSRS and mastery evidence · ${candidate.reason}`,
          revision: true, revisionReason: candidate.reason, revisionDueCards: candidate.dueCards,
          updatedAt: now.toISOString()
        } as smart_task;
        const changed = JSON.stringify(next) !== JSON.stringify(existing);
        if (changed) {
          save_task_record(store, owner, next);
          updated.push(next);
          affected.push(next);
          emit(store, owner, { type: 'task.updated', task: next });
        }
        continue;
      }
      if (existing && existing.status === 'done') {
        const updatedToday = existing.updatedAt && local_day(Date.parse(existing.updatedAt)) === local_day(nowMs);
        if (updatedToday) { skipped.push(`${candidate.title}: already completed today`); continue; }
      }
      if (count >= 1000) { skipped.push(`${candidate.title}: task limit reached`); continue; }
      const task: smart_task = {
        id: randomUUID(), title: candidate.title, course: 'Revision', status: 'todo', dueAt,
        estMins: candidate.estMins, priority: 4, notes: `Auto-scheduled from FSRS and mastery evidence · ${candidate.reason}`,
        steps: ['Open the revision material', 'Work through the due items', 'Mark what still feels shaky'],
        createdAt: now.toISOString(), updatedAt: now.toISOString(), revision: true, revisionSource: candidate.sourceKey,
        revisionReason: candidate.reason, revisionDueCards: candidate.dueCards
      } as smart_task;
      insert_task_record(store, owner, task);
      created.push(task);
      affected.push(task);
      bySource.set(candidate.sourceKey, task);
      count += 1;
      emit(store, owner, { type: 'task.created', task });
    }
    if (affected.length) {
      const affectedIds = new Set(affected.map(task => task.id));
      const occupied = tasks.filter(task => !affectedIds.has(task.id)).flatMap(task => task.plan?.slots || []);
      const preserved = affected.flatMap(task => (task.plan?.slots || []).filter(slot => slot.done || Date.parse(slot.end) > nowMs));
      const inputs = affected.map(task => {
        const doneMins = (task.plan?.slots || []).filter(slot => slot.done).reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
        const futureMins = (task.plan?.slots || []).filter(slot => !slot.done && Date.parse(slot.end) > nowMs).reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
        return { ...task, estMins: Math.max(0, task.estMins - doneMins - futureMins) };
      }).filter(task => task.estMins > 0);
      if (inputs.length) {
        const planned = schedule(inputs, default_policy(), [...occupied, ...preserved, ...routines], now);
        const plannedById = new Map(planned.map(task => [task.id, task]));
        for (const task of affected) {
          const fresh = plannedById.get(task.id);
          if (!fresh) continue;
          const preservedSlots = (task.plan?.slots || []).filter(slot => slot.done || Date.parse(slot.end) > nowMs);
          const merged: smart_task = {
            ...task, plan: { ...task.plan, policy: default_policy(), lastPlannedAt: now.toISOString(), slots: [...preservedSlots, ...fresh.plan.slots].sort((a, b) => a.start.localeCompare(b.start)), unscheduledMins: fresh.plan.unscheduledMins }
          } as smart_task;
          save_task_record(store, owner, merged);
          const indexCreated = created.findIndex(item => item.id === merged.id);
          if (indexCreated !== -1) created[indexCreated] = merged;
          const indexUpdated = updated.findIndex(item => item.id === merged.id);
          if (indexUpdated !== -1) updated[indexUpdated] = merged;
          affected[affected.indexOf(task)] = merged;
        }
      }
    }
    store.exec('commit');
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
  if (created.length || updated.length) emit(store, owner, { type: 'weekly.update', plan: { revisions: created.length + updated.length } });
  const totalMinutes = affected.reduce((sum, task) => sum + task.estMins, 0);
  return {
    created: created.length, updated: updated.length, skipped: skipped.length, skippedReasons: skipped.slice(0, 6),
    dueCards, tasks: [...created, ...updated], minutes: totalMinutes,
    summary: affected.length
      ? `Synced ${affected.length} revision block${affected.length === 1 ? '' : 's'} (${totalMinutes} min) from ${dueCards} due card${dueCards === 1 ? '' : 's'}.`
      : 'Nothing due for revision right now.'
  };
};

export const smart_overview = (store: DatabaseSync, owner: string, now = new Date()) => {
  const nowMs = now.getTime();
  const tasks = list_task_records(store, owner);
  const routines = list_routines(store, owner);
  const latestPolicy = tasks.map(task => task.plan?.policy).filter((value): value is policy => !!value).sort((a, b) => (b.maxDailyMins || 0) - (a.maxDailyMins || 0))[0];
  const maxDailyMins = Math.max(30, Math.min(840, latestPolicy?.maxDailyMins || default_policy().maxDailyMins));
  const budgets = allocate_subject_budgets(tasks, maxDailyMins, now);
  const backlog = tasks.filter(task => task.status !== 'done').map(task => {
    const due = Date.parse(task.dueAt);
    const overdue = Number.isFinite(due) && due <= nowMs;
    const missedSlots = (task.plan?.slots || []).filter(slot => !slot.done && Date.parse(slot.end) <= nowMs);
    const missedMins = missedSlots.reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
    const unscheduledMins = Number(task.plan?.unscheduledMins || 0);
    return {
      id: task.id, title: task.title || 'Task', course: task.course || null, dueAt: task.dueAt, estMins: task.estMins,
      status: task.status, overdue, missedMins: Math.round(missedMins), missedSlots: missedSlots.length,
      unscheduledMins: Math.round(unscheduledMins), remainingMins: Math.round(Math.max(0, task.estMins - missedMins - unscheduledMins))
    };
  }).filter(item => item.overdue || item.missedSlots > 0 || item.unscheduledMins > 0)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.missedMins - a.missedMins || a.dueAt.localeCompare(b.dueAt));
  const exams = tasks.filter(task => task.type === 'exam' && task.status !== 'done').map(task => {
    const due = Date.parse(task.dueAt);
    const ms = due - nowMs;
    const hours = Math.max(0, ms) / 3600000;
    const days = ms <= 0 ? 0 : Math.ceil(hours / 24);
    return {
      id: task.id, title: task.title || 'Exam', dueAt: task.dueAt, course: task.course || null,
      daysLeft: days, hoursLeft: Math.round(hours), overdue: ms <= 0,
      label: ms <= 0 ? 'Exam date passed' : days <= 1 ? `${Math.max(1, Math.round(hours))} hours left` : `${days} day${days === 1 ? '' : 's'} left`
    };
  }).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const sessions = store.prepare(`select json_extract(data, '$.endedAt') as endedAt, json_extract(data, '$.minutesWorked') as minutes from study_sessions where owner = ? and status = 'completed'`).all(owner);
  const activity = new Map<string, { tasks: number; sessions: number; minutes: number }>();
  const add = (date: string, patch: { tasks?: number; sessions?: number; minutes?: number }) => {
    const bucket = activity.get(date) || { tasks: 0, sessions: 0, minutes: 0 };
    bucket.tasks += patch.tasks || 0; bucket.sessions += patch.sessions || 0; bucket.minutes += patch.minutes || 0;
    activity.set(date, bucket);
  };
  for (const task of tasks) {
    if (task.status !== 'done') continue;
    const at = Date.parse(task.updatedAt || task.dueAt);
    if (Number.isFinite(at)) add(local_day(at), { tasks: 1 });
  }
  for (const session of sessions) {
    const at = Date.parse(String(session.endedAt || ''));
    if (!Number.isFinite(at)) continue;
    add(local_day(at), { sessions: 1, minutes: Math.max(0, Number(session.minutes) || 0) });
  }
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 84 }, (_, index) => {
    const date = new Date(today); date.setDate(date.getDate() - (83 - index));
    const key = local_day(date.getTime());
    const bucket = activity.get(key) || { tasks: 0, sessions: 0, minutes: 0 };
    const count = bucket.tasks + bucket.sessions;
    const intensity = count === 0 && bucket.minutes === 0 ? 0 : Math.min(4, 1 + Math.floor(bucket.minutes / 30) + Math.floor(count / 3));
    return { date: key, count, tasks: bucket.tasks, sessions: bucket.sessions, minutes: Math.round(bucket.minutes), intensity };
  });
  let streak = 0;
  for (let offset = 0; offset < 365; offset++) {
    const date = new Date(today); date.setDate(date.getDate() - offset);
    const bucket = activity.get(local_day(date.getTime()));
    if (bucket && (bucket.tasks + bucket.sessions > 0 || bucket.minutes > 0)) streak += 1;
    else if (offset === 0) continue;
    else break;
  }
  const activeDays = days.filter(day => day.count > 0 || day.minutes > 0).length;
  return {
    generatedAt: now.toISOString(),
    stats: planner_stats(store, owner),
    routines,
    backlog: { count: backlog.length, items: backlog.slice(0, 50) },
    exams,
    budgets,
    heatmap: { days, streak, activeDays, maxMinutes: Math.max(0, ...days.map(day => day.minutes)) }
  };
};

export const planner_ics_export = (store: DatabaseSync, owner: string, now = new Date()) =>
  build_planner_ics(list_task_records(store, owner), list_routines(store, owner), now);
