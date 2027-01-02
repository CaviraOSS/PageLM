'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from '../../_components/Icon';
import type { Layout } from '../../_components/WorkspaceProvider';
import { Loader } from '../_studio/loader';
import { Skeleton } from '../_studio/shadcn/ui/skeleton';
import { SPRING_LAYOUT } from '../_studio/core';
import PlannerDialogs, { type PlannerDialogKind } from './PlannerDialogs';
import PlannerSmartPanel from './PlannerSmartPanel';
import PlannerTabs from './PlannerTabs';
import { usePlannerUpdates } from './PlannerReminders';
import { clock, reminderFields, requestJson, slotPath, taskDay, taskDeletePrompt, taskFields, taskLength, taskPath, type Task, type TaskDraft } from './task-data';
import { useTasks } from './useTasks';

export type PlannerPageProps = {
  ready: boolean;
  layout: Layout;
  navigate: (destination: string) => void;
  toast: (message: string) => void;
};

const emptyTask = { title: '', due: '', minutes: '60' };
const emptyReminder = { text: '', due: '', task: '' };
let taskDraft = emptyTask;
let reminderDraft = emptyReminder;
let reminderExpanded = false;

const taskTools = [
  { key: 'materials', title: 'Create study materials', label: 'Create study materials for', icon: 'notes' },
  { key: 'study', title: 'Study session', label: 'Study', icon: 'play' },
  { key: 'edit', title: 'Edit task', label: 'Edit', icon: 'edit' },
  { key: 'plan', title: 'Plan task', label: 'Plan', icon: 'clock' },
  { key: 'delete', title: 'Remove assignment', label: 'Remove', icon: 'trash' }
] as const;
type TaskTool = typeof taskTools[number]['key'];

function ReminderForm({ tasks, ready, toast }: Pick<PlannerPageProps, 'ready' | 'toast'> & { tasks: Task[] }) {
  const { connected } = usePlannerUpdates();
  const [draft, setDraft] = useState(reminderDraft);
  const [open, setOpen] = useState(reminderExpanded);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const update = (patch: Partial<typeof emptyReminder>) => {
    reminderDraft = { ...reminderDraft, ...patch };
    setDraft(reminderDraft);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || request.current) return;
    const fields = reminderFields(draft, tasks);
    if (!fields) { toast('Enter a reminder and a valid time.'); return; }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const response = await fetch('/reminders/schedule', {
        ...requestJson('POST', fields), signal: controller.signal
      });
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(response.status === 404 ? 'That task is no longer available.' : 'Could not schedule the reminder.');
      if (reminderDraft === draft) update(emptyReminder);
      toast('Reminder scheduled.');
    } catch (reason) {
      if (!controller.signal.aborted) toast(reason instanceof Error ? reason.message : 'Could not schedule the reminder.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  };
  return <details id="liveReminderDetails" className="live-reminder-details" open={open}
    onToggle={event => { reminderExpanded = event.currentTarget.open; setOpen(reminderExpanded); }}>
    <summary>Schedule a reminder</summary>
    <form id="liveReminderForm" className="live-task-form" onSubmit={event => void submit(event)}>
      <label>Reminder<input type="text" name="text" maxLength={5000} value={draft.text} required
        onChange={event => update({ text: event.currentTarget.value })} /></label>
      <label>When<input type="datetime-local" name="due" value={draft.due} required
        onChange={event => update({ due: event.currentTarget.value })} /></label>
      <label>Task (optional)<select name="task" value={tasks.some(task => task.id === draft.task) ? draft.task : ''}
        onChange={event => update({ task: event.currentTarget.value })}>
        <option value="">No task</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
      </select></label>
      <button className="action primary" type="submit" disabled={!ready || busy}>{busy ? 'Scheduling…' : 'Schedule'}</button>
    </form>
    <small id="liveReminderStatus" role="status">{connected
      ? 'Connected. Due reminders appear while the workspace is open.'
      : 'Connecting. Due reminders will appear after the workspace reconnects.'}</small>
  </details>;
}

export default function PlannerPage({ ready, layout, navigate, toast }: PlannerPageProps) {
  const { tasks, busy, loading, error, mutate, reload } = useTasks(ready);
  const [draft, setDraft] = useState(taskDraft);
  const [dialog, setDialog] = useState<{ kind: PlannerDialogKind; task: Task; trigger: HTMLElement; close: () => void } | null>(null);
  const title = useRef<HTMLInputElement>(null);
  const focusTitle = useCallback(() => title.current, []);
  const complete = tasks.filter(task => task.status === 'done').length;

  const change = (patch: Partial<TaskDraft>) => {
    taskDraft = { ...taskDraft, ...patch };
    setDraft(taskDraft);
  };

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const fields = taskFields(draft);
    if (!fields) { toast('Enter a title, due date and estimate.'); return; }
    const failure = await mutate({ url: '/tasks', method: 'POST', body: { ...fields, priority: 3, status: 'todo' } });
    if (!failure && taskDraft === draft) change(emptyTask);
  };

  function taskTool(tool: TaskTool, task: Task, trigger: HTMLElement) {
    if (tool === 'delete') {
      if (window.confirm(taskDeletePrompt(task))) void mutate({ url: taskPath(task.id), method: 'DELETE' });
    } else if (tool === 'plan') void mutate({ url: `${taskPath(task.id)}/plan`, method: 'POST' });
    else {
      const next = { kind: tool, task, trigger, close: () => setDialog(current => current === next ? null : current) };
      setDialog(next);
    }
  }

  return <div className="page-scroll pln-amoled-root" data-react-planner="" style={{ background: '#000000' }}>
    <style>{`
      .pln-amoled-root .live-task-form,
      .pln-amoled-root .task.live-task,
      .pln-amoled-root .planner-empty {
        background: transparent !important;
        border: 0 !important;
        border-top: 1px solid #252525 !important;
        border-radius: 0 !important;
      }
      .pln-amoled-root .task.live-task { border-top: 1px solid #252525 !important; padding: 11px 0 !important; }
      .pln-amoled-root .live-task-form input,
      .pln-amoled-root .live-task-form select {
        background: #050506 !important;
        border: 1px solid #252525 !important;
        color: #f5f5f5 !important;
        border-radius: 9px !important;
      }
      .pln-amoled-root .action.primary {
        background: #f5f5f5 !important;
        border-color: #f5f5f5 !important;
        color: #050506 !important;
      }
      .pln-amoled-root .action.secondary {
        background: transparent !important;
        border: 1px solid #252525 !important;
        color: #f5f5f5 !important;
      }
    `}</style>
    <div className="page">
      <button className="backlink" type="button" onClick={() => navigate('practice')}><Icon name="left" size={17} /> {layout === 'workspace' ? 'Studio' : 'Practice'}</button>
      <header className="page-head">
        <div><h1>Homework planner</h1><p>{tasks.length ? `${complete} of ${tasks.length} completed` : 'Deadlines and study time in one place'}</p></div>
        <button className="action secondary" type="button" disabled={busy || !tasks.length}
          onClick={() => void mutate({ url: '/planner/weekly', method: 'POST', body: {} })}><Icon name="clock" size={18} /> Plan the week</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <form id="taskForm" className="live-task-form" onSubmit={event => void add(event)}>
        <label>Assignment<input id="taskText" ref={title} name="title" maxLength={500} required placeholder="e.g. Biology lab write-up"
          value={draft.title} onChange={event => change({ title: event.currentTarget.value })} /></label>
        <label>Due date<input name="due" type="datetime-local" required value={draft.due}
          onChange={event => change({ due: event.currentTarget.value })} /></label>
        <label>Minutes needed<input name="minutes" type="number" min={1} max={100000} required value={draft.minutes}
          onChange={event => change({ minutes: event.currentTarget.value })} /></label>
        <button className="action primary" type="submit" disabled={busy}><Icon name="plus" size={18} /> Add</button>
      </form>
      <ReminderForm tasks={tasks} ready={ready} toast={toast} />
      <PlannerSmartPanel ready={ready} toast={toast} onTasksChanged={reload} />
      <PlannerTabs tasks={tasks}>
        <div className="list">
          {loading ? <div role="status" className="planner-skeleton"><div className="planner-loading"><Loader variant="dither" size={24} label="Loading tasks" /><span className="sr-only">Loading tasks…</span></div><Skeleton className="planner-skeleton-row" /><Skeleton className="planner-skeleton-row" /><Skeleton className="planner-skeleton-row" /></div>
            : !tasks.length ? (error ? <button className="action secondary" type="button" onClick={() => void reload()}>Try again</button>
              : <div className="planner-empty"><h2>Nothing due yet</h2><p>Add an assignment with its due date, then let PageLM plan study time around it.</p></div>)
              : <AnimatePresence initial={false}>{tasks.map(task => {
                const due = new Date(task.dueAt), done = task.status === 'done', late = !done && due.getTime() < Date.now();
                const slots = task.plan?.slots ?? [];
                return <motion.div key={task.id} layout transition={SPRING_LAYOUT} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className={`task live-task${done ? ' done' : ''}`}>
                  <button type="button" className="check" role="checkbox" aria-checked={done} aria-label={task.title} disabled={busy}
                    onClick={() => void mutate({ url: taskPath(task.id), method: 'PATCH', body: { status: done ? 'todo' : 'done' } })}><Icon name="check" size={15} /></button>
                  <div className="task-text"><span className="live-task-title">{task.title}</span>
                    <small className="live-task-meta">
                      {Number.isFinite(due.getTime()) && <span className={`live-task-due${late ? ' is-late' : ''}`}>{late ? 'Overdue' : 'Due'} · {taskDay(due)}, {clock(due)}</span>}
                      <span>{taskLength(task.estMins)}</span>
                    </small>
                    {slots.length > 0 && <div className="live-slots">{slots.map(slot => {
                      const start = new Date(slot.start), end = new Date(slot.end), url = slotPath(task.id, slot.id);
                      return <span className={`live-slot${slot.done ? ' is-done' : ''}`} key={slot.id}>
                        <label><input type="checkbox" checked={Boolean(slot.done)} disabled={busy}
                          onChange={event => void mutate({ url, method: 'PATCH', body: { done: event.currentTarget.checked } })} />
                          <span><b>{taskDay(start)}</b> {clock(start)} – {clock(end)}</span>
                        </label>
                        <button className="live-slot-skip" type="button" disabled={busy || slot.done}
                          onClick={() => { if (window.confirm('Skip this study slot and reschedule the remaining time?')) void mutate({ url, method: 'PATCH', body: { skip: true } }); }}>
                          Skip and reschedule
                        </button>
                      </span>;
                    })}</div>}
                    {Boolean(task.plan?.unscheduledMins) && <small className="live-task-meta">{taskLength(task.plan!.unscheduledMins!)} still to schedule</small>}
                  </div>
                  <div className="live-task-tools">{taskTools.map(tool => <button type="button" className="icon-button" key={tool.key}
                    title={tool.title} aria-label={`${tool.label} ${task.title}`} disabled={busy || (done && tool.key === 'plan')}
                    onClick={event => taskTool(tool.key, task, event.currentTarget)}><Icon name={tool.icon} size={16} /></button>)}</div>
                </motion.div>;
              })}</AnimatePresence>}
        </div>
      </PlannerTabs>
    </div>
    {dialog && <PlannerDialogs key={`${dialog.kind}:${dialog.task.id}`} task={dialog.task} liveTask={tasks.find(task => task.id === dialog.task.id)}
      kind={dialog.kind} trigger={dialog.trigger} fallback={focusTitle} busy={busy} reload={reload} onClose={dialog.close}
      save={body => mutate({ url: taskPath(dialog.task.id), method: 'PATCH', body })} />}
  </div>;
}
