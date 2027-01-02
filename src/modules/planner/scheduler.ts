import * as crypto from 'node:crypto';

export type policy = { pomodoroMins: number; breakMins: number; maxDailyMins: number; cram?: boolean };
export type slot = { id: string; taskId: string; start: string; end: string; kind: 'focus' | 'review'; done?: boolean };
export type task = { id: string; dueAt: string; estMins: number; priority: number; status: string; plan?: { slots: slot[]; policy: policy; lastPlannedAt: string } };

export const schedule = (tasks: task[], policy: policy, occupied: slot[] = [], now = new Date(), blocked: slot[] = []) => {
  const first = new Date(now); first.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, i) => {
    const start = new Date(first); start.setDate(start.getDate() + i);
    const next = new Date(start); next.setDate(next.getDate() + 1);
    const work = new Date(start); work.setHours(8, 0, 0, 0);
    const end = new Date(start); end.setHours(22, 0, 0, 0);
    return { start: start.getTime(), next: next.getTime(), work: work.getTime(), end: end.getTime(), used: 0, slots: [] as { start: number; end: number }[] };
  });
  for (const [index, slot] of [...occupied, ...blocked].entries()) {
    const start = Date.parse(slot.start), end = Date.parse(slot.end);
    for (const day of days) {
      if (index < occupied.length && start >= day.start && start < day.next) day.used += (end - start) / 60000;
      if (start < day.next && end > day.start) day.slots.push({ start, end });
    }
  }
  const planned = new Map<string, slot[]>();
  const unscheduled = new Map<string, number>();
  const score = (task: task) => 0.5 / Math.max(1, (Date.parse(task.dueAt) - now.getTime()) / 86400000) + 0.3 * task.priority / 5 + 0.2 * Math.min(1, task.estMins / 240);
  for (const task of [...tasks].sort((a, b) => score(b) - score(a))) {
    const out: slot[] = [];
    planned.set(task.id, out);
    if (task.status === 'done') continue;
    let remaining = task.estMins;
    const deadline = Date.parse(task.dueAt) - 7200000;
    for (const day of days) {
      if (remaining <= 0) break;
      let cursor = Math.max(day.work, now.getTime());
      while (remaining > 0 && day.used < policy.maxDailyMins) {
        const mins = Math.min(policy.pomodoroMins, remaining, policy.maxDailyMins - day.used);
        const finish = cursor + mins * 60000;
        if (finish > day.end || finish > deadline) break;
        const conflict = day.slots.find(slot => cursor < slot.end && finish > slot.start);
        if (conflict) { cursor = conflict.end + policy.breakMins * 60000; continue; }
        const slot: slot = { id: crypto.randomUUID(), taskId: task.id, start: new Date(cursor).toISOString(), end: new Date(finish).toISOString(), kind: mins === remaining ? 'review' : 'focus' };
        day.slots.push({ start: cursor, end: finish }); out.push(slot); remaining -= mins; day.used += mins;
        cursor = finish + policy.breakMins * 60000;
      }
    }
    unscheduled.set(task.id, remaining);
  }
  const at = now.toISOString();
  return tasks.map(task => ({ ...task, plan: { slots: planned.get(task.id) || [], policy, lastPlannedAt: at, unscheduledMins: unscheduled.get(task.id) || 0 } }));
};

const minutes_of = (value: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]), mins = Number(match[2]);
  if (hours < 0 || hours > 24 || mins < 0 || mins > 59 || (hours === 24 && mins > 0)) return null;
  return hours * 60 + mins;
};

export const normalize_time = (value: string): string | null => {
  const trimmed = value.trim();
  const match = /^(\d{1,2})[:.]?(\d{2})?\s*(am|pm)?$/i.exec(trimmed);
  if (!match) return null;
  let hours = Number(match[1]);
  const mins = Number(match[2] ?? '0');
  const meridiem = match[3]?.toLowerCase();
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  }
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

export type dated_window = { start: string; end: string; minutes: number };

export const window_minutes = (start_time: string, end_time: string): number | null => {
  const start = minutes_of(start_time), end = minutes_of(end_time);
  if (start === null || end === null || end <= start) return null;
  return end - start;
};

export type budget_task = task & { title?: string; course?: string; type?: string; metrics?: { minutesSpent?: number } };
export type subject_budget = {
  subject: string;
  allocatedMins: number;
  demandedMins: number;
  urgency: number;
  nearestDeadlineAt: string | null;
  taskIds: string[];
  reason: string;
};

// Deadline-aware allocation: each subject's share follows remaining minutes and urgency, then is capped
// by the daily focus budget. Near-deadline subjects keep a guaranteed slice instead of being crowded out.
export const allocate_subject_budgets = (tasks: budget_task[], maxDailyMins: number, now = new Date()): { totalMinutes: number; maxDailyMins: number; subjects: subject_budget[] } => {
  const nowMs = now.getTime();
  const cap = Math.max(0, Math.min(840, Math.round(maxDailyMins)));
  const subjects = new Map<string, { demanded: number; weight: number; nearest: number | null; taskIds: string[]; urgent: number }>();
  for (const task of tasks) {
    if (task.status === 'done') continue;
    const done_mins = (task.plan?.slots || []).filter(slot => slot.done).reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
    const remaining = Math.max(0, Number(task.estMins) - done_mins);
    if (remaining <= 0) continue;
    const subject = (task.course || '').trim() || 'General';
    const due = Date.parse(task.dueAt);
    const days_left = Number.isFinite(due) ? Math.max(0.1, (due - nowMs) / 86400000) : 30;
    const overdue = Number.isFinite(due) && due <= nowMs;
    const urgency = (1 / (1 + days_left)) * 0.75 + (Math.max(1, Math.min(5, task.priority || 3)) / 5) * 0.25 + (overdue ? 0.5 : 0);
    const entry = subjects.get(subject) || { demanded: 0, weight: 0, nearest: null, taskIds: [], urgent: 0 };
    entry.demanded += remaining;
    entry.weight += remaining * Math.max(0.15, urgency);
    if (Number.isFinite(due) && (entry.nearest === null || due < entry.nearest)) entry.nearest = due;
    if (overdue || days_left <= 2) entry.urgent = Math.max(entry.urgent, remaining);
    entry.taskIds.push(task.id);
    subjects.set(subject, entry);
  }
  const entries = [...subjects.entries()];
  const totalWeight = entries.reduce((sum, [, entry]) => sum + entry.weight, 0);
  const totalDemand = entries.reduce((sum, [, entry]) => sum + entry.demanded, 0);
  const totalMinutes = Math.min(cap, Math.round(totalDemand));
  const allocation = new Map<string, number>();
  if (totalWeight > 0 && totalMinutes > 0) {
    for (const [subject, entry] of entries) {
      allocation.set(subject, Math.min(entry.demanded, Math.floor((entry.weight / totalWeight) * totalMinutes)));
    }
    let used = [...allocation.values()].reduce((sum, value) => sum + value, 0);
    let remaining = totalMinutes - used;
    const sorted = [...entries].sort((a, b) => b[1].weight - a[1].weight);
    let guard = 0;
    while (remaining > 0 && guard++ < 1000) {
      let progressed = false;
      for (const [subject, entry] of sorted) {
        if (remaining <= 0) break;
        const current = allocation.get(subject) || 0;
        if (current >= entry.demanded) continue;
        const add = Math.min(remaining, Math.max(1, Math.ceil((entry.weight / totalWeight) * totalMinutes / 10)));
        const next = Math.min(entry.demanded, current + add);
        remaining -= next - current;
        allocation.set(subject, next);
        progressed = true;
      }
      if (!progressed) break;
    }
  }
  const subjectsList: subject_budget[] = entries.map(([subject, entry]) => ({
    subject,
    allocatedMins: allocation.get(subject) || 0,
    demandedMins: Math.round(entry.demanded),
    urgency: Math.round(entry.weight / Math.max(1, entry.demanded) * 100) / 100,
    nearestDeadlineAt: entry.nearest === null ? null : new Date(entry.nearest).toISOString(),
    taskIds: entry.taskIds,
    reason: entry.nearest !== null && entry.nearest <= nowMs ? 'Overdue work is prioritised first'
      : entry.nearest !== null && entry.nearest - nowMs <= 2 * 86400000 ? 'Deadline within 48 hours'
        : entry.demanded > cap ? 'Demand exceeds today\'s focus budget; spread across the week'
          : 'Allocated by remaining workload and urgency'
  })).sort((a, b) => b.allocatedMins - a.allocatedMins || b.urgency - a.urgency || a.subject.localeCompare(b.subject));
  return { totalMinutes: subjectsList.reduce((sum, item) => sum + item.allocatedMins, 0), maxDailyMins: cap, subjects: subjectsList };
};

export type missed_reschedule_change = { taskId: string; title: string; missedMins: number; unscheduledMins: number; newSlots: slot[] };
export type missed_reschedule_result<T extends task> = { tasks: (T & { plan?: { slots: slot[]; policy: policy; lastPlannedAt: string; unscheduledMins?: number } })[]; changes: missed_reschedule_change[] };

// Frees missed past slots, boosts overdue tasks and places only the missing minutes into future openings.
export const reschedule_missed = <T extends task>(tasks: T[], policy: policy, now = new Date(), routines: slot[] = []): missed_reschedule_result<T> => {
  const nowMs = now.getTime();
  const preserved = new Map<string, slot[]>();
  const affected = new Map<string, { missedMins: number; effectiveDueAt: string; boost: number; original: T }>();
  const all_preserved: slot[] = [];
  for (const task of tasks) {
    const slots = task.plan?.slots || [];
    const keep = slots.filter(slot => slot.done || Date.parse(slot.end) > nowMs);
    preserved.set(task.id, keep);
    all_preserved.push(...keep);
    if (task.status === 'done') continue;
    const missed = slots.filter(slot => !slot.done && Date.parse(slot.end) <= nowMs);
    const missedMins = missed.reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
    const done_mins = keep.filter(slot => slot.done).reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
    const future_mins = keep.filter(slot => !slot.done).reduce((sum, slot) => sum + Math.max(0, (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), 0);
    const due = Date.parse(task.dueAt);
    const overdue_unplanned = slots.length === 0 && Number.isFinite(due) && due <= nowMs;
    const overdue_with_missed = missed.length > 0 && Number.isFinite(due) && due <= nowMs;
    const remaining = missed.length > 0
      ? Math.max(missedMins, Number(task.estMins) - done_mins - future_mins)
      : overdue_unplanned ? Math.max(0, Number(task.estMins) - done_mins - future_mins) : 0;
    const future_after_deadline = keep.some(slot => !slot.done && Number.isFinite(due) && Date.parse(slot.end) > due);
    if (remaining <= 0 && !future_after_deadline) continue;
    affected.set(task.id, {
      missedMins: Math.max(remaining, 1),
      effectiveDueAt: Number.isFinite(due) && due <= nowMs ? new Date(nowMs + 24 * 3600000).toISOString() : task.dueAt,
      boost: overdue_with_missed || overdue_unplanned ? 1 : 0,
      original: task
    });
  }
  if (!affected.size) return { tasks: tasks.map(task => ({ ...task })), changes: [] };
  const inputs = [...affected.values()].map(({ original, missedMins, effectiveDueAt, boost }) => ({
    ...original, dueAt: effectiveDueAt, estMins: missedMins, priority: Math.min(5, (original.priority || 3) + boost), status: 'todo'
  }));
  const planned = schedule(inputs, policy, [...all_preserved, ...routines], now);
  const plannedById = new Map(planned.map(task => [task.id, task]));
  const changes: missed_reschedule_change[] = [];
  const nextTasks = tasks.map(task => {
    const change = affected.get(task.id);
    if (!change) return { ...task };
    const fresh = plannedById.get(task.id);
    if (!fresh) return { ...task };
    const keep = preserved.get(task.id) || [];
    const merged = [...keep, ...fresh.plan.slots].sort((a, b) => a.start.localeCompare(b.start));
    changes.push({
      taskId: task.id, title: (task as task & { title?: string }).title || 'Task', missedMins: Math.round(change.missedMins),
      unscheduledMins: fresh.plan.unscheduledMins, newSlots: fresh.plan.slots
    });
    return {
      ...task,
      estMins: task.estMins,
      priority: task.priority,
      dueAt: task.dueAt,
      plan: { ...task.plan, slots: merged, policy, lastPlannedAt: now.toISOString(), unscheduledMins: fresh.plan.unscheduledMins }
    } as T & { plan?: { slots: slot[]; policy: policy; lastPlannedAt: string; unscheduledMins?: number } };
  });
  return { tasks: nextTasks, changes };
};
