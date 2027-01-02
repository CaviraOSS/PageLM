'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { requestJson } from './task-data';
import { disableBrowserNotifications, enableBrowserNotifications, notificationPermission, notificationsOptedIn, notificationsSupported } from './browser-notifications';

type SmartOverview = {
  generatedAt: string;
  stats: { totalTasks: number; completedTasks: number; totalPlannedMinutes: number; completedMinutes: number; onTimeRatio: number };
  routines: Routine[];
  backlog: { count: number; items: BacklogItem[] };
  exams: ExamCountdown[];
  budgets: { totalMinutes: number; maxDailyMins: number; subjects: BudgetSubject[] };
  heatmap: { days: HeatmapDay[]; streak: number; activeDays: number; maxMinutes: number };
};
type Routine = { id: string; title: string; course: string | null; kind: 'routine' | 'class'; daysOfWeek: number[]; date: string | null; startTime: string; endTime: string; durationMins: number; location: string | null; active: boolean };
type BacklogItem = { id: string; title: string; course: string | null; dueAt: string; estMins: number; overdue: boolean; missedMins: number; missedSlots: number; unscheduledMins: number; remainingMins: number };
type ExamCountdown = { id: string; title: string; dueAt: string; course: string | null; daysLeft: number; hoursLeft: number; overdue: boolean; label: string };
type BudgetSubject = { subject: string; allocatedMins: number; demandedMins: number; urgency: number; nearestDeadlineAt: string | null; reason: string };
type HeatmapDay = { date: string; count: number; tasks: number; sessions: number; minutes: number; intensity: number };

const DAYS: [number, string][] = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
const dayLabel = (days: number[], date: string | null) => date || (days.length === 7 ? 'Every day' : days.map(day => DAYS.find(item => item[0] === day)?.[1] || day).join(', '));
const fmtDate = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString([], { month: 'short', day: 'numeric' }) : value;
};

const heatColor = (intensity: number) => intensity <= 0 ? '#15151a' : intensity === 1 ? '#1c2a3b' : intensity === 2 ? '#284266' : intensity === 3 ? '#4369a8' : '#7f9fe6';
const autoSyncKey = 'pagelm.planner.autoRevisions';
const lastSyncKey = 'pagelm.planner.lastAutoRevisions';

export default function PlannerSmartPanel({ ready, toast, onTasksChanged }: { ready: boolean; toast: (message: string) => void; onTasksChanged: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [overview, setOverview] = useState<SmartOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [routinesOpen, setRoutinesOpen] = useState(false);
  const [routineDraft, setRoutineDraft] = useState({ title: '', course: '', days: [1, 3, 5] as number[], startTime: '18:00', endTime: '19:00', kind: 'routine' as 'routine' | 'class' });
  const [examDraft, setExamDraft] = useState({ title: '', due: '', minutes: '60' });
  const [permission, setPermission] = useState<string>('default');
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [optedIn, setOptedIn] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const request = useRef<AbortController | null>(null);
  const autoRun = useRef('');
  const callbacks = useRef({ toast, onTasksChanged });
  useEffect(() => { callbacks.current = { toast, onTasksChanged }; });

  useEffect(() => {
    setPermission(notificationPermission());
    setOptedIn(notificationsOptedIn());
    try { setAutoSync(localStorage.getItem(autoSyncKey) === '1'); } catch { setAutoSync(false); }
    return () => request.current?.abort();
  }, []);

  useEffect(() => {
    if (!ready || !autoSync) return;
    const today = new Date().toISOString().slice(0, 10);
    let last = '';
    try { last = localStorage.getItem(lastSyncKey) || ''; } catch { /* storage may be disabled */ }
    if (last === today || autoRun.current === today) return;
    autoRun.current = today;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/planner/revisions', { ...requestJson('POST', {}), signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        try { localStorage.setItem(lastSyncKey, today); } catch { /* storage may be disabled */ }
        if (data.created || data.updated) {
          callbacks.current.toast(data.summary || 'Revision blocks synced.');
          await callbacks.current.onTasksChanged();
        }
      } catch { /* auto-sync is best-effort */ }
    })();
    return () => controller.abort();
  }, [ready, autoSync]);

  function changeAutoSync(enabled: boolean) {
    setAutoSync(enabled);
    try {
      if (enabled) localStorage.setItem(autoSyncKey, '1');
      else localStorage.removeItem(autoSyncKey);
    } catch { /* storage may be disabled */ }
  }

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError('');
    try {
      const response = await fetch('/planner/smart', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Could not load planner insights.');
      const data = await response.json();
      if (controller.signal.aborted) return;
      setOverview(data as SmartOverview);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load planner insights.');
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);

  function toggleOpen(next: boolean) {
    setOpen(next);
    if (next && !overview && ready) void load();
  }

  async function run(label: string, work: () => Promise<string>) {
    if (!ready || busy) return;
    setBusy(label);
    setError('');
    try {
      const message = await work();
      if (message) toast(message);
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed. Try again.';
      setError(message);
      toast(message);
    } finally { setBusy(''); }
  }

  const syncRevisions = () => run('revisions', async () => {
    const response = await fetch('/planner/revisions', { ...requestJson('POST', {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not sync revisions.');
    await onTasksChanged();
    return data.summary || 'Revision blocks synced.';
  });

  const rescheduleMissed = () => run('reschedule', async () => {
    const response = await fetch('/planner/reschedule', { ...requestJson('POST', {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not reschedule missed work.');
    await onTasksChanged();
    return data.rescheduled ? `Rescheduled ${data.rescheduled} task${data.rescheduled === 1 ? '' : 's'} around missed slots.` : 'Nothing missed — your schedule is current.';
  });

  const exportIcs = () => run('ics', async () => {
    const response = await fetch('/planner/calendar.ics', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not export the calendar.');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'pagelm-planner.ics'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Calendar exported as .ics.';
  });

  async function toggleNotifications() {
    if (optedIn) {
      disableBrowserNotifications();
      setOptedIn(false);
      return;
    }
    const result = await enableBrowserNotifications();
    setPermission(result.permission);
    setOptedIn(notificationsOptedIn());
    toast(result.message);
  }

  async function addRoutine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!routineDraft.title.trim()) { toast('Add a routine title.'); return; }
    if (!routineDraft.days.length) { toast('Pick at least one weekday.'); return; }
    await run('routine', async () => {
      const response = await fetch('/planner/routines', { ...requestJson('POST', { action: 'create', ...routineDraft, title: routineDraft.title.trim(), course: routineDraft.course.trim() || null }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not save the routine.');
      setRoutineDraft(previous => ({ ...previous, title: '', course: '' }));
      return 'Recurring routine added.';
    });
  }

  async function routineAction(action: 'toggle' | 'delete', id: string) {
    await run('routine', async () => {
      const response = await fetch('/planner/routines', { ...requestJson('POST', { action, id }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update the routine.');
      return action === 'delete' ? 'Routine removed.' : 'Routine updated.';
    });
  }

  async function importTimetableFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 55000) { toast('Timetable files up to 55 KB are supported.'); return; }
    const content = await file.text();
    await run('timetable', async () => {
      const response = await fetch('/planner/timetable', { ...requestJson('POST', { content, filename: file.name }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not import that timetable.');
      const warning = Array.isArray(data.warnings) && data.warnings.length ? ` ${data.warnings[0]}` : '';
      return `Imported ${data.imported ?? 0} timetable ${data.imported === 1 ? 'entry' : 'entries'}${data.skipped ? `, skipped ${data.skipped}` : ''}.${warning}`;
    });
  }

  async function addExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const due = new Date(examDraft.due);
    const estMins = Number(examDraft.minutes);
    if (!examDraft.title.trim() || !Number.isFinite(due.getTime()) || !Number.isInteger(estMins) || estMins < 1) { toast('Enter an exam title, date and estimate.'); return; }
    await run('exam', async () => {
      const response = await fetch('/tasks', {
        ...requestJson('POST', { title: examDraft.title.trim(), dueAt: due.toISOString(), estMins, priority: 5, status: 'todo', type: 'exam' })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not add the exam countdown.');
      setExamDraft({ title: '', due: '', minutes: '60' });
      await onTasksChanged();
      return 'Exam countdown added.';
    });
  }

  const notificationsOn = optedIn && permission === 'granted';

  return (
    <details className="planner-smart" open={open} onToggle={event => toggleOpen(event.currentTarget.open)}>
      <style>{`
        [data-react-planner] .planner-smart { margin: 0 0 14px; border: 1px solid var(--task-edge); border-radius: 13px; background: var(--task-panel); }
        [data-react-planner] .planner-smart > summary { padding: 12px 14px; color: #d9dcea; cursor: pointer; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
        [data-react-planner] .planner-smart > summary::marker { color: var(--task-muted); }
        [data-react-planner] .planner-smart-body { display: grid; gap: 14px; padding: 0 14px 14px; min-width: 0; }
        [data-react-planner] .smart-toolbar { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
        [data-react-planner] .smart-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; align-items: start; }
        [data-react-planner] .smart-card { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--task-edge); border-radius: 12px; background: var(--task-row); min-width: 0; }
        [data-react-planner] .smart-card h3 { margin: 0; font-size: 13px; color: #e2e4ee; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        [data-react-planner] .smart-card h3 span { color: var(--task-muted); font-size: 11px; font-weight: 500; }
        [data-react-planner] .smart-card p, [data-react-planner] .smart-card small { margin: 0; color: var(--task-muted); font-size: 12px; line-height: 1.45; }
        [data-react-planner] .smart-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
        [data-react-planner] .smart-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; padding: 7px 9px; border: 1px solid #20222a; border-radius: 9px; background: #0b0c10; font-size: 12px; }
        [data-react-planner] .smart-row strong { font-size: 12.5px; overflow-wrap: anywhere; }
        [data-react-planner] .smart-row small { color: var(--task-muted); font-size: 11px; }
        [data-react-planner] .smart-row.is-overdue strong, [data-react-planner] .smart-row.is-danger strong { color: #ffb2a9; }
        [data-react-planner] .smart-row-tools { display: flex; gap: 5px; align-items: center; }
        [data-react-planner] .smart-mini { min-height: 28px !important; padding: 4px 8px !important; font-size: 11px !important; border-radius: 7px !important; }
        [data-react-planner] .smart-exam-count { font-size: 20px; font-weight: 700; letter-spacing: -.03em; color: #e9edff; }
        [data-react-planner] .smart-budget-row { display: grid; gap: 4px; }
        [data-react-planner] .smart-budget-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; }
        [data-react-planner] .smart-budget-head span { color: var(--task-muted); font-size: 11px; }
        [data-react-planner] .smart-bar { height: 6px; border-radius: 99px; background: #1e2028; overflow: hidden; }
        [data-react-planner] .smart-bar i { display: block; height: 100%; border-radius: inherit; background: #8ea2e6; }
        [data-react-planner] .smart-heatmap { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, 11px); gap: 3px; justify-content: start; overflow-x: auto; padding-bottom: 2px; }
        [data-react-planner] .smart-heat-cell { width: 11px; height: 11px; border-radius: 3px; background: #15151a; }
        [data-react-planner] .smart-days { display: flex; flex-wrap: wrap; gap: 5px; }
        [data-react-planner] .smart-day-chip { display: inline-flex; align-items: center; gap: 4px; padding: 4px 7px; border: 1px solid #272a34; border-radius: 7px; color: var(--task-muted); font-size: 11px; cursor: pointer; }
        [data-react-planner] .smart-day-chip input { width: auto !important; min-height: 0 !important; margin: 0; }
        [data-react-planner] .smart-form { display: grid; gap: 8px; margin: 0; padding: 0; border: 0; background: transparent; }
        [data-react-planner] .smart-form label { display: grid; gap: 4px; color: var(--task-muted); font-size: 11.5px; }
        [data-react-planner] .smart-form input, [data-react-planner] .smart-form select { min-height: 32px !important; padding: 5px 8px !important; font-size: 12px !important; border-radius: 8px !important; }
        [data-react-planner] .smart-form-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: end; }
        [data-react-planner] .smart-form-row > label { flex: 1 1 110px; min-width: 0; }
        [data-react-planner] .smart-routine-row { align-items: center; }
        [data-react-planner] .smart-routine-row.is-off { opacity: .55; }
        [data-react-planner] .smart-error { color: #ffb2a9; font-size: 12px; margin: 0; }
        [data-react-planner] .smart-tag { padding: 2px 6px; border: 1px solid #2d3140; border-radius: 6px; color: var(--task-muted); font-size: 10px; }
        [data-react-planner] .smart-auto { display: inline-flex; align-items: center; gap: 6px; color: var(--task-muted); font-size: 12px; cursor: pointer; }
        [data-react-planner] .smart-auto input { width: auto; min-height: 0; margin: 0; accent-color: #aecef1; }
      `}</style>
      <summary><Icon name="clock" size={16} /> Smart planner · revisions, timetable, budget &amp; insights</summary>
      <div className="planner-smart-body">
        <div className="smart-toolbar">
          <button className="action primary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => void syncRevisions()}><Icon name="card" size={15} /> {busy === 'revisions' ? 'Syncing…' : 'Sync FSRS revisions'}</button>
          <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => void rescheduleMissed()}><Icon name="clock" size={15} /> {busy === 'reschedule' ? 'Rescheduling…' : 'Reschedule missed work'}</button>
          <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => void exportIcs()}>Export .ics</button>
          <button className="action secondary smart-mini" type="button" disabled={mounted && !notificationsSupported()} onClick={() => void toggleNotifications()} title={notificationsOn ? 'Disable browser notifications' : 'Enable browser notifications (asks for permission)'}>
            {notificationsOn ? 'Notifications on' : 'Enable browser notifications'}
          </button>
          <label className="smart-auto" title="Automatically sync due FSRS and weak-topic revision blocks once a day when the planner opens">
            <input type="checkbox" checked={autoSync} disabled={!ready} onChange={event => changeAutoSync(event.currentTarget.checked)} /> Auto-sync revisions daily
          </label>
          {permission === 'unsupported' && <small>Notifications are unsupported in this browser.</small>}
          {permission === 'denied' && <small>Notifications are blocked in browser settings.</small>}
          {loading && <small role="status">Loading insights…</small>}
        </div>
        {error && <p className="smart-error" role="alert">{error}</p>}
        {overview && <>
          <div className="smart-grid">
            <section className="smart-card" aria-labelledby="smartExamsTitle">
              <h3 id="smartExamsTitle">Exam countdowns <span>{overview.exams.length}</span></h3>
              {overview.exams.length ? <ul className="smart-list">
                {overview.exams.slice(0, 5).map(exam => <li key={exam.id} className={`smart-row${exam.overdue ? ' is-overdue' : ''}`}>
                  <span><strong>{exam.title}</strong><small>{fmtDate(exam.dueAt)}{exam.course ? ` · ${exam.course}` : ''}</small></span>
                  <span className="smart-exam-count">{exam.overdue ? 'Passed' : exam.daysLeft <= 1 ? `${exam.hoursLeft}h` : `${exam.daysLeft}d`}</span>
                </li>)}
              </ul> : <p>No exams tracked yet. Add one below to get a countdown.</p>}
              <form className="smart-form" onSubmit={addExam}>
                <div className="smart-form-row">
                  <label>Exam<input name="examTitle" maxLength={500} placeholder="Physics final" value={examDraft.title} disabled={!ready || !!busy} onChange={event => setExamDraft({ ...examDraft, title: event.target.value })} /></label>
                  <label>When<input name="examDue" type="datetime-local" value={examDraft.due} disabled={!ready || !!busy} onChange={event => setExamDraft({ ...examDraft, due: event.target.value })} /></label>
                </div>
                <div className="smart-form-row">
                  <label>Prep minutes<input name="examMinutes" type="number" min={1} max={100000} value={examDraft.minutes} disabled={!ready || !!busy} onChange={event => setExamDraft({ ...examDraft, minutes: event.target.value })} /></label>
                  <button className="action secondary smart-mini" type="submit" disabled={!ready || !!busy}>Add exam</button>
                </div>
              </form>
            </section>
            <section className="smart-card" aria-labelledby="smartBacklogTitle">
              <h3 id="smartBacklogTitle">Study backlog <span>{overview.backlog.count} item{overview.backlog.count === 1 ? '' : 's'}</span></h3>
              {overview.backlog.items.length ? <ul className="smart-list">
                {overview.backlog.items.slice(0, 8).map(item => <li key={item.id} className={`smart-row${item.overdue ? ' is-overdue' : ''}`}>
                  <span><strong>{item.title}</strong><small>{[item.overdue ? 'Overdue' : '', item.missedSlots ? `${item.missedSlots} missed slot${item.missedSlots === 1 ? '' : 's'} (${item.missedMins} min)` : '', item.unscheduledMins ? `${item.unscheduledMins} min unscheduled` : ''].filter(Boolean).join(' · ') || 'Needs attention'}</small></span>
                  <small>Due {fmtDate(item.dueAt)}</small>
                </li>)}
              </ul> : <p>No overdue or unscheduled work. Nice.</p>}
              <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy || !overview.backlog.count} onClick={() => void rescheduleMissed()}>Reschedule backlog</button>
            </section>
            <section className="smart-card" aria-labelledby="smartBudgetTitle">
              <h3 id="smartBudgetTitle">Today&apos;s subject budget <span>{overview.budgets.totalMinutes} / {overview.budgets.maxDailyMins} min</span></h3>
              {overview.budgets.subjects.length ? <div className="smart-list">
                {overview.budgets.subjects.map(subject => <div className="smart-budget-row" key={subject.subject}>
                  <div className="smart-budget-head"><strong>{subject.subject}</strong><span>{subject.allocatedMins} of {subject.demandedMins} min</span></div>
                  <div className="smart-bar" role="img" aria-label={`${subject.subject}: ${subject.allocatedMins} of ${subject.demandedMins} minutes allocated`}><i style={{ width: `${Math.min(100, Math.round((subject.allocatedMins / Math.max(1, overview.budgets.maxDailyMins)) * 100))}%` }} /></div>
                  <small>{subject.reason}{subject.nearestDeadlineAt ? ` · next deadline ${fmtDate(subject.nearestDeadlineAt)}` : ''}</small>
                </div>)}
              </div> : <p>No open tasks to budget yet.</p>}
            </section>
            <section className="smart-card" aria-labelledby="smartHeatTitle">
              <h3 id="smartHeatTitle">Activity heatmap <span>{overview.heatmap.streak} day streak</span></h3>
              <div className="smart-heatmap" role="img" aria-label={`Study activity over the last 12 weeks: ${overview.heatmap.activeDays} active days, best ${overview.heatmap.maxMinutes} minutes in a day`}>
                {overview.heatmap.days.map(day => <span key={day.date} className="smart-heat-cell" title={`${day.date}: ${day.minutes} min, ${day.tasks} tasks, ${day.sessions} sessions`} style={{ background: heatColor(day.intensity) }} />)}
              </div>
              <small>{overview.heatmap.activeDays} active days in the last 12 weeks · study minutes come from completed focus sessions.</small>
            </section>
          </div>
          <section className="smart-card" aria-labelledby="smartRoutinesTitle">
            <h3 id="smartRoutinesTitle">Recurring routines &amp; timetable <span>{overview.routines.length} entr{overview.routines.length === 1 ? 'y' : 'ies'}</span></h3>
            {overview.routines.length ? <ul className="smart-list">
              {overview.routines.map(routine => <li key={routine.id} className={`smart-row smart-routine-row${routine.active ? '' : ' is-off'}`}>
                <span><strong>{routine.title}</strong><small>{dayLabel(routine.daysOfWeek, routine.date)} · {routine.startTime}–{routine.endTime} ({routine.durationMins} min){routine.course ? ` · ${routine.course}` : ''}{routine.location ? ` · ${routine.location}` : ''}</small></span>
                <span className="smart-row-tools">
                  <span className="smart-tag">{routine.kind === 'class' ? 'Class' : 'Routine'}</span>
                  <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => void routineAction('toggle', routine.id)}>{routine.active ? 'Pause' : 'Resume'}</button>
                  <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => void routineAction('delete', routine.id)}>Remove</button>
                </span>
              </li>)}
            </ul> : <p>No recurring routines yet. Add a weekly study block or import your school timetable.</p>}
            <button className="action secondary smart-mini" type="button" disabled={!ready || !!busy} onClick={() => setRoutinesOpen(value => !value)}>{routinesOpen ? 'Hide routine form' : 'Add routine / import timetable'}</button>
            {routinesOpen && <div className="smart-grid">
              <form className="smart-form" onSubmit={addRoutine}>
                <div className="smart-form-row">
                  <label>Title<input name="routineTitle" maxLength={200} placeholder="Evening revision" value={routineDraft.title} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, title: event.target.value })} /></label>
                  <label>Type<select name="routineKind" value={routineDraft.kind} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, kind: event.target.value as 'routine' | 'class' })}><option value="routine">Study routine</option><option value="class">Class / lecture</option></select></label>
                </div>
                <div className="smart-days" role="group" aria-label="Weekdays">{DAYS.map(([value, label]) => <label key={value} className="smart-day-chip"><input type="checkbox" checked={routineDraft.days.includes(value)} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, days: event.target.checked ? [...new Set([...routineDraft.days, value])].sort((a, b) => a - b) : routineDraft.days.filter(day => day !== value) })} />{label}</label>)}</div>
                <div className="smart-form-row">
                  <label>Start<input name="routineStart" type="time" value={routineDraft.startTime} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, startTime: event.target.value })} /></label>
                  <label>End<input name="routineEnd" type="time" value={routineDraft.endTime} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, endTime: event.target.value })} /></label>
                  <label>Course<input name="routineCourse" maxLength={120} placeholder="Optional" value={routineDraft.course} disabled={!ready || !!busy} onChange={event => setRoutineDraft({ ...routineDraft, course: event.target.value })} /></label>
                </div>
                <button className="action secondary smart-mini" type="submit" disabled={!ready || !!busy}>Save routine</button>
              </form>
              <div className="smart-form">
                <label>Timetable file (CSV or ICS)
                  <input type="file" accept=".csv,.tsv,.txt,.ics,.ical" disabled={!ready || !!busy} onChange={event => { void importTimetableFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
                </label>
                <small>CSV headers: title/subject, day or date, start, end (or duration), optional course and location. Weekly ICS events import as recurring classes; dated events import once.</small>
              </div>
            </div>}
          </section>
        </>}
      </div>
    </details>
  );
}
