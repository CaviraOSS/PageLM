'use client';

import { useEffect, useState } from 'react';

type slot = { id: string; start: string; end: string; done?: boolean };
type task = { id: string; title: string; dueAt: string; estMins: number; status: string; plan?: { slots: slot[]; unscheduledMins?: number } };

export default function Planner() {
  const [tasks, set_tasks] = useState<task[]>([]), [title, set_title] = useState(''), [due, set_due] = useState(''), [minutes, set_minutes] = useState('60');
  const [loading, set_loading] = useState(true), [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const load = async (signal?: AbortSignal) => {
    const res = await fetch('/tasks', { cache: 'no-store', signal });
    if (!res.ok) throw new Error('Could not load your tasks.');
    const data = await res.json(); set_tasks(data.tasks);
  };
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch(() => { if (!controller.signal.aborted) set_error('Could not load your tasks.'); }).finally(() => { if (!controller.signal.aborted) set_loading(false); });
    return () => controller.abort();
  }, []);
  const action = async (url: string, method: string, body?: object) => {
    set_busy(true); set_error('');
    try {
      const res = await fetch(url, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      if (!res.ok) throw new Error('Could not update your planner. Try again.');
      await load(); return true;
    } catch (err) { set_error(err instanceof Error ? err.message : 'Could not update your planner.'); return false; }
    finally { set_busy(false); }
  };
  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const at = new Date(due), estimate = Number(minutes);
    if (!title.trim() || !Number.isFinite(at.getTime()) || !Number.isInteger(estimate) || estimate < 1 || estimate > 100000) { set_error('Enter a title, valid due date and estimate.'); return; }
    if (await action('/tasks', 'POST', { title: title.trim(), dueAt: at.toISOString(), estMins: estimate, priority: 3, status: 'todo' })) { set_title(''); set_due(''); set_minutes('60'); }
  };
  const complete = tasks.filter(task => task.status === 'done').length;
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Planner</h1><span>Make space for the work ahead.</span></div><span className="card-count">{complete} of {tasks.length} complete</span></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="planner-layout"><section className="planner-tasks"><div className="planner-title"><h2>Your tasks</h2><button type="button" disabled={busy || loading || !tasks.length} onClick={() => void action('/planner/weekly', 'POST', {})}>Plan the week</button></div>
      {loading ? <p role="status">Loading tasks…</p> : !tasks.length ? <p className="planner-empty">No tasks yet. Add one to start planning.</p> : tasks.map(task => <article className="planner-task" key={task.id}><div className="task-top"><label><input type="checkbox" checked={task.status === 'done'} disabled={busy} onChange={event => void action(`/tasks/${encodeURIComponent(task.id)}`, 'PATCH', { status: event.target.checked ? 'done' : 'todo' })} /><span className={task.status === 'done' ? 'task-done' : ''}>{task.title}</span></label><button type="button" aria-label={`Delete ${task.title}`} disabled={busy} onClick={() => void action(`/tasks/${encodeURIComponent(task.id)}`, 'DELETE')}>×</button></div><p>Due {new Date(task.dueAt).toLocaleString()} · {task.estMins} min</p>{task.plan && <div className="task-slots">{task.plan.slots.length ? task.plan.slots.map(slot => <div key={slot.id}><label><input type="checkbox" checked={!!slot.done} disabled={busy} onChange={event => void action(`/slots/${encodeURIComponent(task.id)}/${encodeURIComponent(slot.id)}`, 'PATCH', { done: event.target.checked })} /> {new Date(slot.start).toLocaleString()} – {new Date(slot.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</label></div>) : <span>No time scheduled.</span>}{!!task.plan.unscheduledMins && <span>{task.plan.unscheduledMins} min not scheduled</span>}</div>}<button className="plan-task" type="button" disabled={busy || task.status === 'done'} onClick={() => void action(`/tasks/${encodeURIComponent(task.id)}/plan`, 'POST')}>{task.plan ? 'Plan again' : 'Plan task'}</button></article>)}
    </section><aside className="card-editor"><h2>Add a task</h2><p>Choose a due date and a rough estimate.</p><form onSubmit={add}><label>Task<input required maxLength={500} value={title} onChange={event => set_title(event.target.value)} placeholder="e.g. Review chapter 3" /></label><label>Due date<input required type="datetime-local" value={due} onChange={event => set_due(event.target.value)} /></label><label>Estimated minutes<input required type="number" min={1} max={100000} value={minutes} onChange={event => set_minutes(event.target.value)} /></label><button type="submit" disabled={busy || loading || !title.trim() || !due}>Add task</button></form></aside></div>
  </div>;
}
