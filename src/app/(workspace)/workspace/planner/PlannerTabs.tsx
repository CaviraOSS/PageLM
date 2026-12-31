'use client';

import { useId, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import PlannerCalendar from './PlannerCalendar';
import type { Task } from './task-data';

const tabs = ['list', 'calendar'] as const;
let lastTab: typeof tabs[number] = 'list';

export default function PlannerTabs({ tasks, children }: { tasks: Task[]; children: ReactNode }) {
  const [tab, setTab] = useState(lastTab);
  const [calendarVisited, setCalendarVisited] = useState(lastTab === 'calendar');
  const triggers = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  function activate(value: typeof tabs[number]) {
    lastTab = value;
    setTab(value);
    if (value === 'calendar') setCalendarVisited(true);
  }

  function keydown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
    let target: number;
    switch (event.key) {
      case 'ArrowLeft': target = (index - direction + tabs.length) % tabs.length; break;
      case 'ArrowRight': target = (index + direction + tabs.length) % tabs.length; break;
      case 'Home': target = 0; break;
      case 'End': target = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    activate(tabs[target]);
    triggers.current[target]?.focus();
  }

  return <div className="studio-planner-tabs">
    <div className="studio-tablist" role="tablist" aria-label="Planner view">
      {tabs.map((value, index) => <button key={value} id={`${id}-${value}-tab`} type="button" role="tab"
        className={`studio-tab${tab === value ? ' is-active' : ''}`} aria-selected={tab === value}
        aria-controls={`${id}-${value}-panel`} tabIndex={tab === value ? 0 : -1}
        ref={node => { triggers.current[index] = node; }} onClick={() => activate(value)} onKeyDown={event => keydown(event, index)}>
        {value === 'list' ? 'List' : 'Calendar'}
      </button>)}
    </div>
    <div className="studio-tabpanel" id={`${id}-list-panel`} role="tabpanel" aria-labelledby={`${id}-list-tab`} hidden={tab !== 'list'} tabIndex={0}>{children}</div>
    <div className="studio-tabpanel studio-calendar-panel" id={`${id}-calendar-panel`} role="tabpanel" aria-labelledby={`${id}-calendar-tab`} hidden={tab !== 'calendar'} tabIndex={0}>
      {calendarVisited && <PlannerCalendar tasks={tasks} />}
    </div>
  </div>;
}
