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
