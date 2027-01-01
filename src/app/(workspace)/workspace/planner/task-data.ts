export type TaskStatus = 'todo' | 'doing' | 'done' | 'blocked';

export type TaskFile = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedAt?: string;
};

export type TaskType = 'homework' | 'project' | 'lab' | 'essay' | 'exam';
export const taskTypes: [TaskType, string][] = [['homework', 'Homework'], ['project', 'Project'], ['lab', 'Lab'], ['essay', 'Essay'], ['exam', 'Exam']];
export type StudySlot = { id: string; start: string; end: string; done?: boolean };
export type Task = {
  id: string;
  title: string;
  dueAt: string;
  estMins: number;
  course?: string;
  type?: TaskType;
  notes?: string;
  status: TaskStatus;
  files?: TaskFile[];
  plan?: { slots?: StudySlot[]; unscheduledMins?: number };
};

export type StorageQuota = { used: number; limit: number };

export const taskPath = (id: string) => `/tasks/${encodeURIComponent(id)}`;
export const slotPath = (task: string, slot: string) => `/slots/${encodeURIComponent(task)}/${encodeURIComponent(slot)}`;
export const clock = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export const requestJson = (method: string, body: object): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body)
});

export function reminderFields({ text, due, task }: { text: string; due: string; task: string }, tasks: Task[]) {
  const date = new Date(due);
  if (!text.trim() || !Number.isFinite(date.getTime())) return null;
  return {
    text: text.trim(),
    scheduledFor: date.toISOString(),
    ...(tasks.some(item => item.id === task) ? { taskId: task } : {})
  };
}

export const taskDeletePrompt = (task: Task) => `Delete "${task.title}"? Its attached sources, study sessions and reminders will also be deleted.`;

export type TaskDraft = { title: string; due: string; minutes: string };

export function taskFields({ title, due, minutes }: TaskDraft) {
  const date = new Date(due), estMins = Number(minutes);
  if (!title.trim() || !Number.isFinite(date.getTime()) || !Number.isInteger(estMins) || estMins < 1 || estMins > 100000) return null;
  return { title: title.trim(), dueAt: date.toISOString(), estMins };
}

export function taskChanges(task: Task, draft: TaskDraft) {
  const fields = taskFields(draft);
  if (!fields) return null;
  const changes: Partial<typeof fields> = {}, expected: Partial<typeof fields> = {};
  if (fields.title !== task.title) { changes.title = fields.title; expected.title = task.title; }
  if (draft.due !== localDate(new Date(task.dueAt))) { changes.dueAt = fields.dueAt; expected.dueAt = task.dueAt; }
  if (fields.estMins !== task.estMins) { changes.estMins = fields.estMins; expected.estMins = task.estMins; }
  return { changes, expected };
}

export function taskDay(date: Date) {
  const now = new Date();
  const serial = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const days = (serial(date) - serial(now)) / 86400000;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

export function taskLength(minutes: number) {
  const total = Number(minutes) || 0;
  const hours = Math.floor(total / 60), rest = total % 60;
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}

export function readQuota(value: Partial<StorageQuota> | null | undefined): StorageQuota | null {
  const used = Number(value?.used), limit = Number(value?.limit);
  return Number.isFinite(used) && used >= 0 && Number.isFinite(limit) && limit > 0 ? { used, limit } : null;
}
