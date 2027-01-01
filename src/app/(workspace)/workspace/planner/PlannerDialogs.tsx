'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import TaskSourceDialog from './TaskSourceDialog';
import { localDate, requestJson, taskChanges, taskPath, taskTypes, type Task, type TaskType } from './task-data';

export type PlannerDialogKind = 'edit' | 'materials' | 'study';
const dialogTitles = { edit: 'Edit task', materials: 'Study materials', study: 'Study session' } as const;
const materialTypes = { summary: 'Summary', studyGuide: 'Study guide', flashcards: 'Flashcards', quiz: 'Quiz' } as const;
type MaterialType = keyof typeof materialTypes;
type MaterialCard = { front: string; back: string };
type StudySession = { id: string; taskId: string; slotId?: string; startedAt: string };
const uuid = /^[a-f0-9-]{36}$/i;

function useDialogRequest() {
  const lifetime = useRef<AbortController | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => { controller.abort(); running.current = false; };
  }, []);
  const run = useCallback(async (work: (signal: AbortSignal) => Promise<void>) => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || running.current) return;
    running.current = true;
    setError('');
    setBusy(true);
    try { await work(signal); }
    catch (reason) { if (!signal.aborted) setError(reason instanceof Error ? reason.message : 'Request failed. Try again.'); }
    finally {
      if (!signal.aborted) {
        running.current = false;
        setBusy(false);
      }
    }
  }, []);
  return { busy, error, run, setError };
}

function TaskEdit({ task, busy, save, onClose }: {
  task: Task;
  busy: boolean;
  save: (patch: object) => Promise<string>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ title: task.title, due: localDate(new Date(task.dueAt)), minutes: String(task.estMins) }));
  const [type, setType] = useState<TaskType>(task.type || 'homework');
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const update = taskChanges(task, draft);
    if (!update) { setError('Enter a title, due date and estimate.'); return; }
    const changes: Record<string, unknown> = { ...update.changes };
    if (type !== (task.type || 'homework')) changes.type = type;
    if (!Object.keys(changes).length) { onClose(); return; }
    setError('');
    const failure = await save({ ...changes, expected: update.expected });
    if (failure) setError(failure);
    else onClose();
  };
  return <form id="liveTaskEdit" className="live-card-form" onSubmit={event => void submit(event)}>
    <label>Assignment<input name="title" maxLength={500} value={draft.title} required data-dialog-initial-focus=""
      onChange={event => setDraft({ ...draft, title: event.currentTarget.value })} /></label>
    <label>Due date<input type="datetime-local" name="due" value={draft.due} required
      onChange={event => setDraft({ ...draft, due: event.currentTarget.value })} /></label>
    <div className="live-form-row">
      <label>Estimated minutes<input type="number" name="minutes" min={1} max={100000} value={draft.minutes} required
        onChange={event => setDraft({ ...draft, minutes: event.currentTarget.value })} /></label>
      <label>Type<select name="type" value={type} onChange={event => setType(event.currentTarget.value as TaskType)}>
        {taskTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    <small>Changing the title may refresh suggested steps. After changing the deadline or estimate, plan the task again to update its study slots. Marking a task as an exam adds it to the countdown panel.</small>
    {error && <p role="alert">{error}</p>}
    <button className="action primary" type="submit" disabled={busy}>Save changes</button>
  </form>;
}

function TaskMaterials({ task }: { task: Task }) {
  const { busy, error, run } = useDialogRequest();
  const [type, setType] = useState<MaterialType>('summary');
  const [result, setResult] = useState<{ type: MaterialType; content: string | MaterialCard[] } | null>(null);
  const [saved, setSaved] = useState<number[]>([]);

  const generate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async signal => {
      const response = await fetch(`${taskPath(task.id)}/materials`, { ...requestJson('POST', { type }), signal });
      if (!response.ok) throw new Error(response.status === 429 ? 'The planner is busy. Try again shortly.' : 'Could not generate materials for this task.');
      const { materials } = await response.json();
      if (type === 'flashcards'
        ? !Array.isArray(materials) || !materials.length || materials.length > 15 || !materials.every(card => card && typeof card.front === 'string' && card.front.trim() && card.front.length <= 1000 && typeof card.back === 'string' && card.back.trim() && card.back.length <= 2000)
        : typeof materials !== 'string' || !materials.trim() || materials.length > 128000) throw new Error('Could not read the generated materials.');
      if (signal.aborted) return;
      setResult({ type, content: materials });
      setSaved([]);
    });
  };
  const save = (card: MaterialCard, index: number) => {
    void run(async signal => {
      const response = await fetch('/flashcards', {
        ...requestJson('POST', { question: card.front, answer: card.back, tag: task.title.slice(0, 200) }), signal
      });
      if (!response.ok) throw new Error('Could not save the card.');
      if (!signal.aborted) setSaved(current => [...current, index]);
    });
  };
  return <>
    <p>{task.title}</p>
    <form id="liveMaterialsForm" className="live-card-form" onSubmit={generate}>
      <label>Type<select name="type" value={type} disabled={busy} data-dialog-initial-focus="" onChange={event => setType(event.currentTarget.value as MaterialType)}>
        {(Object.keys(materialTypes) as MaterialType[]).map(item => <option key={item} value={item}>{materialTypes[item]}</option>)}
      </select></label>
      <small>The task title, notes and steps are sent to the configured model. Attachments are not included.</small>
      <button className="action primary" type="submit" disabled={busy}>{busy ? 'Working…' : 'Generate'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <><h3>{materialTypes[result.type]}</h3>
      {Array.isArray(result.content) ? result.content.map((card, index) => (
        <div className="notice" key={index}><p><strong>{card.front}</strong><br />{card.back}<br />
          <button className="action secondary" type="button" disabled={busy || saved.includes(index)} onClick={() => save(card, index)}>
            {saved.includes(index) ? 'Saved' : 'Save card'}
          </button>
        </p></div>
      )) : <p className="live-material-text">{result.content}</p>}
    </>}
  </>;
}

function StopStudy({ session, slotStart, busy, stop }: {
  session: StudySession;
  slotStart?: string;
  busy: boolean;
  stop: (id: string, minutes: string, completed: boolean) => void;
}) {
  const [minutes, setMinutes] = useState(() => String(Math.min(1440, Math.max(0, Math.floor((Date.now() - Date.parse(session.startedAt)) / 60000)))));
  const [completed, setCompleted] = useState(false);
  return <form className="live-card-form live-study-session" onSubmit={event => { event.preventDefault(); stop(session.id, minutes, completed); }}>
    <strong>{slotStart ? new Date(slotStart).toLocaleString() : session.slotId ? 'Earlier study slot' : 'No scheduled slot'}</strong>
    <small>Started {new Date(session.startedAt).toLocaleString()}</small>
    <label>Minutes worked<input type="number" name="minutes" min={0} max={1440} value={minutes} required disabled={busy}
      onChange={event => setMinutes(event.currentTarget.value)} /></label>
    {session.slotId && <label className="live-study-completed"><input type="checkbox" name="completed" checked={completed} disabled={busy}
      onChange={event => setCompleted(event.currentTarget.checked)} /> Mark slot completed</label>}
    <button className="action secondary" type="submit" disabled={busy}>Stop session</button>
  </form>;
}

function TaskStudy({ task, reload }: { task: Task; reload: () => Promise<void> }) {
  const { busy, error, run, setError } = useDialogRequest();
  const [slotId, setSlotId] = useState('');
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const slots = task.plan?.slots ?? [];
  const taskId = task.id;

  const load = useCallback(async (signal: AbortSignal, after: string | null = null) => {
    const query = new URLSearchParams({ taskId });
    if (after) query.set('after', after);
    const response = await fetch(`/sessions?${query}`, { cache: 'no-store', signal });
    if (!response.ok) throw new Error('Could not load study sessions.');
    const data = await response.json();
    if (!Array.isArray(data.sessions) || !data.sessions.every((item: StudySession) => item && uuid.test(item.id) && item.taskId === taskId &&
      Number.isFinite(Date.parse(item.startedAt)) && (item.slotId === undefined || typeof item.slotId === 'string')) ||
      (data.next !== null && (typeof data.next !== 'string' || !uuid.test(data.next)))) throw new Error('Could not read study sessions.');
    if (signal.aborted) return;
    setSessions(current => after
      ? [...current, ...data.sessions.filter((item: StudySession) => !current.some(row => row.id === item.id))]
      : data.sessions);
    setNext(data.next);
  }, [taskId]);

  useEffect(() => {
    void run(async signal => {
      try { await load(signal); }
      finally { if (!signal.aborted) setLoading(false); }
    });
  }, [load, run]);

  const update = (path: string, body: object) => {
    void run(async signal => {
      const response = await fetch(path, { ...requestJson('POST', body), signal });
      if (!response.ok) throw new Error(response.status === 409 ? 'This session changed. Refresh the list and try again.' : 'Could not update the study session.');
      if (signal.aborted) return;
      void reload();
      await load(signal);
    });
  };
  const stop = (id: string, minutes: string, completed: boolean) => {
    if (!/^\d+$/.test(minutes) || Number(minutes) > 1440) {
      setError('Enter minutes worked from 0 to 1440.');
      return;
    }
    update(`/sessions/${encodeURIComponent(id)}/stop`, { minutesWorked: Number(minutes), completed });
  };
  return <>
    <p>{task.title}</p>
    <form id="liveStudyStart" className="live-card-form" onSubmit={event => {
      event.preventDefault();
      update('/sessions/start', { taskId, ...(slotId ? { slotId } : {}) });
    }}>
      <label>Study slot<select name="slot" value={slotId} disabled={busy || loading} onChange={event => setSlotId(event.currentTarget.value)}>
        <option value="">No scheduled slot</option>
        {slots.filter(slot => !slot.done).map(slot => <option key={slot.id} value={slot.id}>{new Date(slot.start).toLocaleString()}</option>)}
      </select></label>
      <button className="action primary" type="submit" disabled={busy || loading}>Start session</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <h3 className="section-title">Active sessions</h3>
    {busy || loading ? <p role="status">Working…</p> : !sessions.length && !error ? <p>No active sessions.</p> : null}
    {sessions.map(session => <StopStudy key={session.id} session={session} slotStart={slots.find(slot => slot.id === session.slotId)?.start} busy={busy} stop={stop} />)}
    {next && <button className="action secondary" type="button" disabled={busy} onClick={() => void run(signal => load(signal, next))}>Load more</button>}
    <button className="action secondary" type="button" disabled={busy || loading} onClick={() => void run(signal => load(signal))}>Refresh sessions</button>
  </>;
}

export default function PlannerDialogs({ kind, task, liveTask, trigger, fallback, busy, save, reload, onClose }: {
  kind: PlannerDialogKind;
  task: Task;
  liveTask: Task | undefined;
  trigger: HTMLElement;
  fallback: () => HTMLElement | null;
  busy: boolean;
  save: (patch: object) => Promise<string>;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  return <TaskSourceDialog title={dialogTitles[kind]} trigger={trigger} fallback={fallback} onClose={onClose}>
    {kind === 'edit' ? <TaskEdit task={task} busy={busy} save={save} onClose={onClose} />
      : kind === 'materials' ? <TaskMaterials task={task} /> : <TaskStudy task={liveTask ?? task} reload={reload} />}
  </TaskSourceDialog>;
}
