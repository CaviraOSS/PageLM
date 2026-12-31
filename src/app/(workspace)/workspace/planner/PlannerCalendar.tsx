'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Calendar } from 'fullcalendar/all';
import { clock, type Task } from './task-data';
import 'fullcalendar/skeleton.css';
import 'fullcalendar/themes/classic/palette.css';
import 'fullcalendar/themes/classic/theme.css';

const calendarView = { view: 'dayGridMonth', date: null as Date | null, day: null as Date | null };
const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function calendarEvents(tasks: Task[]) {
  return tasks.flatMap(task => {
    const title = task.title.trim() || 'Untitled task';
    const due = new Date(task.dueAt), done = task.status === 'done';
    const deadline = {
      id: `studio-task-${task.id}`, title, start: due, end: undefined as Date | undefined, allDay: false,
      color: done ? '#1b1c20' : '#222a45', contrastColor: done ? '#a2a8b6' : '#e1e8ff',
      className: `studio-event is-due${done ? ' is-done' : ''}`,
      extendedProps: { detail: `${done ? 'Finished' : 'Due'} · ${Number(task.estMins) || 0} min estimated` }
    };
    const slots = (task.plan?.slots ?? []).flatMap(slot => {
      const start = new Date(slot.start), end = new Date(slot.end);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return [];
      return [{
        id: `studio-slot-${slot.id}`, title: `Study · ${title}`, start, end, allDay: false,
        color: slot.done ? '#161b1a' : '#15302a', contrastColor: slot.done ? '#98b2ac' : '#c8efe6',
        className: `studio-event is-study${slot.done ? ' is-done' : ''}`,
        extendedProps: { detail: slot.done ? 'Completed study slot' : 'Planned study slot' }
      }];
    });
    return [...(Number.isFinite(due.getTime()) ? [deadline] : []), ...slots];
  });
}

function initialDate(events: ReturnType<typeof calendarEvents>) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return events.map(event => event.start).sort((a, b) => a.getTime() - b.getTime()).find(date => date >= today) ?? today;
}

function calendarHours(events: ReturnType<typeof calendarEvents>) {
  let min = 7, max = 21;
  for (const { start, end = start } of events) {
    if (dayKey(start) !== dayKey(end)) { min = 0; max = 24; break; }
    min = Math.min(min, start.getHours());
    max = Math.max(max, Math.min(24, end.getHours() + 1));
  }
  return { min: `${String(min).padStart(2, '0')}:00:00`, max: `${String(max).padStart(2, '0')}:00:00` };
}

export default function PlannerCalendar({ tasks }: { tasks: Task[] }) {
  const host = useRef<HTMLDivElement>(null);
  const widget = useRef<Calendar | null>(null);
  const events = useMemo(() => calendarEvents(tasks), [tasks]);
  const latest = useRef(events);
  const [day, setDay] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);
  const selected = day ? dayKey(day) : '';
  const rows = useMemo(() => events
    .filter(event => dayKey(event.start) === selected)
    .sort((a, b) => a.start.getTime() - b.start.getTime()), [events, selected]);

  useEffect(() => {
    latest.current = events;
    if (!widget.current) return;
    const calendar = widget.current;
    const hours = calendarHours(events);
    calendar.batchRendering(() => {
      calendar.setOption('slotMinTime', hours.min);
      calendar.setOption('slotMaxTime', hours.max);
      calendar.refetchEvents();
    });
  }, [events]);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false, frame = 0;
    const markSelected = () => {
      const key = calendarView.day ? dayKey(calendarView.day) : '';
      node.querySelectorAll<HTMLElement>('[data-study-date]').forEach(cell => cell.classList.toggle('is-picked', cell.dataset.studyDate === key));
    };
    const showDay = (date: Date) => {
      calendarView.day = date;
      setDay(date);
      markSelected();
    };
    void Promise.all([import('fullcalendar/all'), import('fullcalendar/themes/classic')]).then(([{ Calendar }, { default: classic }]) => {
      if (cancelled) return;
      try {
        const start = calendarView.date ?? initialDate(latest.current);
        const hours = calendarHours(latest.current);
        const calendar = new Calendar(node, {
          plugins: [classic],
          initialView: calendarView.view,
          initialDate: start,
          slotMinTime: hours.min,
          slotMaxTime: hours.max,
          headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listMonth' },
          headerToolbarClass: 'studio-calendar-toolbar',
          toolbarTitleClass: 'studio-calendar-title',
          buttonClass: 'studio-calendar-button',
          height: 'auto',
          fixedWeekCount: false,
          firstDay: 1,
          nowIndicator: true,
          eventDisplay: 'block',
          dayMaxEvents: 3,
          events: (_info, success) => success(latest.current),
          allDaySlot: false,
          navLinks: true,
          navLinkDayClick: date => showDay(date),
          dateClick: info => showDay(info.date),
          eventClick: info => { if (info.event.start) showDay(info.event.start); },
          dayCellClass: info => info.isToday ? 'studio-today' : '',
          dayCellDidMount: info => {
            info.el.dataset.studyDate = dayKey(info.date);
            if (calendarView.day && dayKey(calendarView.day) === info.el.dataset.studyDate) info.el.classList.add('is-picked');
          },
          datesSet: info => {
            calendarView.view = info.view.type;
            calendarView.date = info.view.calendar.getDate();
            node.dataset.view = info.view.type;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(markSelected);
          },
          eventDidMount: info => {
            const detail = info.event.extendedProps.detail;
            if (detail) info.el.title = `${info.event.title} — ${detail}`;
          }
        });
        widget.current = calendar;
        calendar.render();
        showDay(calendarView.day ?? start);
      } catch {
        widget.current?.destroy();
        widget.current = null;
        setFailed(true);
      }
    }, () => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      widget.current?.destroy();
      widget.current = null;
    };
  }, []);

  return (
    <>
      <div className="studio-calendar" data-color-scheme="dark" ref={host} />
      {failed && <p className="studio-fallback" role="alert">Calendar view is unavailable right now. Your tasks are still available in the List tab.</p>}
      <div className="studio-calendar-key"><span className="is-due">Deadline</span><span className="is-study">Study time</span></div>
      <section className="studio-day" aria-live="polite" aria-label="Selected day">
        {day ? <>
          <h3>{day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          {rows.length ? <ul>{rows.map(event => <li className={event.className} key={event.id}>
            <time dateTime={event.start.toISOString()}>{clock(event.start)}{event.end ? ` – ${clock(event.end)}` : ''}</time>
            <span><strong>{event.title}</strong><small>{event.extendedProps.detail}</small></span>
          </li>)}</ul> : <p>Nothing planned for this day.</p>}
        </> : !failed ? <p role="status">Loading calendar…</p> : null}
      </section>
    </>
  );
}
