'use client';

import { useId, useState, type ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import PlannerCalendar from './PlannerCalendar';
import type { Task } from './task-data';

type PlannerView = 'list' | 'calendar';
let lastTab: PlannerView = 'list';

export default function PlannerTabs({ tasks, children }: { tasks: Task[]; children: ReactNode }) {
  const [tab, setTab] = useState(lastTab);
  const [calendarVisited, setCalendarVisited] = useState(lastTab === 'calendar');
  const id = useId();
  function activate(value: PlannerView) {
    lastTab = value;
    setTab(value);
    if (value === 'calendar') setCalendarVisited(true);
  }

  return <Tabs value={tab} onValueChange={activate} variant="underline" className="studio-planner-tabs">
    <TabsList aria-label="Planner view">
      <TabsTrigger value="list" id={`${id}-agenda`} aria-controls={`${id}-agenda-panel`}>Agenda</TabsTrigger>
      <TabsTrigger value="calendar" id={`${id}-calendar`} aria-controls={`${id}-calendar-panel`}>Calendar</TabsTrigger>
    </TabsList>
    <div className="studio-tabpanel" id={`${id}-agenda-panel`} role="tabpanel" aria-labelledby={`${id}-agenda`} hidden={tab !== 'list'} tabIndex={0}>{children}</div>
    <div className="studio-tabpanel studio-calendar-panel" id={`${id}-calendar-panel`} role="tabpanel" aria-labelledby={`${id}-calendar`} hidden={tab !== 'calendar'} tabIndex={0}>
      {calendarVisited && <PlannerCalendar tasks={tasks} />}
    </div>
  </Tabs>;
}
