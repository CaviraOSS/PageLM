import * as crypto from 'node:crypto';

export type policy = { pomodoroMins: number; breakMins: number; maxDailyMins: number; cram?: boolean };
export type slot = { id: string; taskId: string; start: string; end: string; kind: 'focus' | 'review'; done?: boolean };
export type task = { id: string; dueAt: string; estMins: number; priority: number; status: string; plan?: { slots: slot[]; policy: policy; lastPlannedAt: string } };

export const schedule = (tasks: task[], policy: policy, occupied: slot[] = [], now = new Date()) => {
  const slots = [...occupied];
  const planned = new Map<string, slot[]>();
  const unscheduled = new Map<string, number>();
  const score = (task: task) => 0.5 / Math.max(1, (Date.parse(task.dueAt) - now.getTime()) / 86400000) + 0.3 * task.priority / 5 + 0.2 * Math.min(1, task.estMins / 240);
  for (const task of [...tasks].sort((a, b) => score(b) - score(a))) {
    const out: slot[] = [];
    planned.set(task.id, out);
    if (task.status === 'done') continue;
    let remaining = task.estMins;
    const deadline = Date.parse(task.dueAt) - 7200000;
    const day = new Date(now);
    day.setHours(8, 0, 0, 0);
    for (let i = 0; i < 14 && remaining > 0; i++) {
      const end = new Date(day); end.setHours(22, 0, 0, 0);
      let cursor = Math.max(day.getTime(), now.getTime());
      let used = slots.filter(slot => {
        const date = new Date(slot.start);
        return date.getFullYear() === day.getFullYear() && date.getMonth() === day.getMonth() && date.getDate() === day.getDate();
      }).reduce((sum, slot) => sum + (Date.parse(slot.end) - Date.parse(slot.start)) / 60000, 0);
      while (remaining > 0 && used < policy.maxDailyMins) {
        const mins = Math.min(policy.pomodoroMins, remaining, policy.maxDailyMins - used);
        const finish = cursor + mins * 60000;
        if (finish > end.getTime() || finish > deadline) break;
        const conflict = slots.find(slot => cursor < Date.parse(slot.end) && finish > Date.parse(slot.start));
        if (conflict) { cursor = Date.parse(conflict.end) + policy.breakMins * 60000; continue; }
        const slot: slot = { id: crypto.randomUUID(), taskId: task.id, start: new Date(cursor).toISOString(), end: new Date(finish).toISOString(), kind: mins === remaining ? 'review' : 'focus' };
        slots.push(slot); out.push(slot); remaining -= mins; used += mins;
        cursor = finish + policy.breakMins * 60000;
      }
      day.setDate(day.getDate() + 1);
    }
    unscheduled.set(task.id, remaining);
  }
  const at = now.toISOString();
  return tasks.map(task => ({ ...task, plan: { slots: planned.get(task.id) || [], policy, lastPlannedAt: at, unscheduledMins: unscheduled.get(task.id) || 0 } }));
};
