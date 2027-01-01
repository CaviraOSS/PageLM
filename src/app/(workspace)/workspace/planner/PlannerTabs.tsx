'use client';

import { useId, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_LAYOUT } from '../_studio/core';
import PlannerCalendar from './PlannerCalendar';
import type { Task } from './task-data';

const tabs = ['list', 'calendar'] as const;
let lastTab: typeof tabs[number] = 'list';

export default function PlannerTabs({ tasks, children }: { tasks: Task[]; children: ReactNode }) {
  const [tab, setTab] = useState(lastTab);
  const [calendarVisited, setCalendarVisited] = useState(lastTab === 'calendar');
  const triggers = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const uid = useId();
  const reduce = useReducedMotion();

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
    <div className="studio-tablist am-segments" role="tablist" aria-label="Planner view">
      {tabs.map((value, index) => <motion.button key={value} id={`${id}-${value}-tab`} type="button" role="tab"
        className={`studio-tab am-segment${tab === value ? ' is-active' : ''}`} aria-selected={tab === value}
        aria-controls={`${id}-${value}-panel`} tabIndex={tab === value ? 0 : -1}
        whileTap={reduce ? undefined : { scale: 0.97 }}
        ref={node => { triggers.current[index] = node; }} onClick={() => activate(value)} onKeyDown={event => keydown(event, index)}>
        {tab === value && <motion.span layoutId={`planner-tab-${uid}`} transition={reduce ? { duration: 0 } : SPRING_LAYOUT} className="am-segment__bg" />}
        <span className="am-segment__label">{value === 'list' ? 'List' : 'Calendar'}</span>
      </motion.button>)}
    </div>
    <div className="studio-tabpanel" id={`${id}-list-panel`} role="tabpanel" aria-labelledby={`${id}-list-tab`} hidden={tab !== 'list'} tabIndex={0}>{children}</div>
    <div className="studio-tabpanel studio-calendar-panel" id={`${id}-calendar-panel`} role="tabpanel" aria-labelledby={`${id}-calendar-tab`} hidden={tab !== 'calendar'} tabIndex={0}>
      {calendarVisited && <PlannerCalendar tasks={tasks} />}
    </div>
  </div>;
}
