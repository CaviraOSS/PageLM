import autoAnimate from '@formkit/auto-animate';
import { driver } from 'driver.js';
import TomSelect from 'tom-select';
import WaveSurfer from 'wavesurfer.js';
import Uppy from '@uppy/core';
import XHRUpload from '@uppy/xhr-upload';
import { parse } from '@markmap/parse';
import { Markmap } from '@markmap/view';
import { classicTheme } from '@markmap/render';
import { Calendar } from 'fullcalendar/all';
import fcClassicTheme from 'fullcalendar/themes/classic';
import Reveal from 'reveal.js';
import { VanillaMachine, normalizeProps, spreadProps } from '@zag-js/vanilla';
import * as tabs from '@zag-js/tabs';
import { shouldStartTour } from './tour-policy.mjs';

import 'driver.js/dist/driver.css';
import 'tom-select/dist/css/tom-select.css';
import 'fullcalendar/skeleton.css';
import 'fullcalendar/themes/classic/palette.css';
import 'fullcalendar/themes/classic/theme.css';
import 'reveal.js/reveal.css';
import './style.css';

type Cleanup = () => void;
type Instance = { root: Element; cleanup: Cleanup };

declare const state: any;
declare const server_tasks: any[];
declare const generated_map: any;
declare const podcast_file: any;
declare const podcast_rate: any;
declare const podcast_data: any;
declare const video_data: any;
declare const video_index: any;
declare const source_task: any;
declare const tasks_busy: any;
declare const load_tasks: any;
declare const update_tasks: any;
declare const render: any;
declare const toast: (message: string) => void;
declare const ready: Promise<unknown>;
declare const setup_required_flag: boolean;
declare const setup_skipped: boolean;
declare const setup_complete: boolean;
declare const go: (route: string) => void;

const reduced = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const read = <T>(getter: () => T, fallback: T): T => {
  try { const value = getter(); return value === undefined || value === null ? fallback : value; } catch { return fallback; }
};
const notify = (message: string) => { try { toast(message); } catch {} };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
const route = () => read(() => state.route, '') as string;
const raf = (fn: () => void) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => fn()) : window.setTimeout(fn, 16));

const mounted = new Map<string, Instance>();
function unmount(key: string) {
  const entry = mounted.get(key);
  if (!entry) return;
  mounted.delete(key);
  try { entry.cleanup(); } catch (error) { console.warn('[studio-ui] cleanup failed', key, error); }
}
function mount(key: string, root: Element | null | undefined, init: () => Cleanup | void) {
  if (!root) { unmount(key); return; }
  const existing = mounted.get(key);
  if (existing && existing.root === root && root.isConnected) return;
  if (existing) unmount(key);
  try {
    const cleanup = init();
    mounted.set(key, { root, cleanup: typeof cleanup === 'function' ? cleanup : () => {} });
  } catch (error) {
    console.warn('[studio-ui] mount failed', key, error);
  }
}

/* ------------------------------------------------------------------ */
/* Studio hub: Driver.js guided tour                                   */
/* ------------------------------------------------------------------ */
function syncHub() {
  const toolbar = document.querySelector('#main .studio-toolbar') as HTMLElement | null;
  const groups = document.getElementById('studioGroups');
  if (!toolbar || !groups) { unmount('hub'); return; }
  mount('hub', toolbar, () => {
    let active: any = null;
    let button = toolbar.querySelector('[data-studio-tour]') as HTMLButtonElement | null;
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'studio-tour-btn';
      button.dataset.studioTour = '';
      button.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 9.8 6l4 .7-2.9 2.8.7 4L8 11.6 4.4 13.5l.7-4L2.2 6.7l4-.7Z"/></svg><span>Take a tour</span>';
      const search = toolbar.querySelector('.studio-search');
      if (search) search.after(button); else toolbar.appendChild(button);
    }
    const onClick = () => {
      try { active?.destroy(); } catch {}
      try {
        active = driver({
          showProgress: true,
          animate: !reduced(),
          allowClose: true,
          overlayColor: '#000000',
          overlayOpacity: 0.74,
          stagePadding: 6,
          stageRadius: 14,
          popoverClass: 'studio-tour-popover',
          progressText: '{{current}} of {{total}}',
          nextBtnText: 'Next',
          prevBtnText: 'Back',
          doneBtnText: 'Done',
          steps: [
            { element: '.practice-lead', popover: { title: 'Start with the basics', description: 'Jump straight into flashcards or a practice quiz from these quick-start tiles.', side: 'bottom', align: 'start' } },
            { element: '.studio-search', popover: { title: 'Find any tool', description: 'Type a name or task to filter the whole toolkit as you go.', side: 'bottom', align: 'end' } },
            { element: '.studio-filters', popover: { title: 'Filter by category', description: 'Narrow the toolkit to create, study, practise or organise.', side: 'bottom', align: 'start' } },
            { element: '#studioGroups', popover: { title: 'The full toolkit', description: 'Open any tool here. Your library and planner stay close by.', side: 'top', align: 'start' } }
          ],
          onDestroyed: () => { active = null; }
        });
        active.drive();
      } catch (error) {
        console.warn('[studio-ui] tour failed', error);
        notify('Could not start the tour.');
      }
    };
    button!.addEventListener('click', onClick);
    return () => {
      button?.removeEventListener('click', onClick);
      try { active?.destroy(); } catch {}
      active = null;
    };
  });
}

/* ------------------------------------------------------------------ */
/* Planner: Zag.js tabs + FullCalendar                                 */
/* ------------------------------------------------------------------ */
function planner_events() {
  const tasks = read(() => server_tasks, []) as any[];
  const events: any[] = [];
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || typeof task !== 'object') continue;
    const label = typeof task.title === 'string' && task.title.trim() ? task.title.trim() : 'Untitled task';
    const due = Date.parse(task.dueAt);
    if (Number.isFinite(due)) {
      events.push({
        id: `studio-task-${task.id}`,
        title: label,
        start: new Date(due),
        allDay: false,
        color: task.status === 'done' ? '#1b1c20' : '#222a45',
        contrastColor: task.status === 'done' ? '#a2a8b6' : '#e1e8ff',
        className: `studio-event is-due${task.status === 'done' ? ' is-done' : ''}`,
        extendedProps: { detail: `${task.status === 'done' ? 'Finished' : 'Due'} · ${Number(task.estMins) || 0} min estimated` }
      });
    }
    const slots = Array.isArray(task.plan?.slots) ? task.plan.slots : [];
    for (const slot of slots) {
      const start = Date.parse(slot?.start), end = Date.parse(slot?.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      events.push({
        id: `studio-slot-${slot.id}`,
        title: `Study · ${label}`,
        start: new Date(start),
        end: new Date(end),
        allDay: false,
        color: slot.done ? '#161b1a' : '#15302a',
        contrastColor: slot.done ? '#98b2ac' : '#c8efe6',
        className: `studio-event is-study${slot.done ? ' is-done' : ''}`,
        extendedProps: { detail: slot.done ? 'Completed study slot' : 'Planned study slot' }
      });
    }
  }
  return events;
}
const day_start = (value: Date | number) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date; };
const day_key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
function planner_initial_date(events: any[]) {
  const today = day_start(Date.now()), starts = events.map(event => event.start as Date).sort((a, b) => a.getTime() - b.getTime());
  return starts.find(start => start >= today) ?? today;
}
function planner_hours(events: any[]) {
  let from = 7, to = 21;
  for (const { start, end } of events) {
    const last: Date = end ?? start;
    if (last.toDateString() !== start.toDateString()) { from = 0; to = 24; break; }
    from = Math.min(from, start.getHours());
    to = Math.max(to, Math.min(24, last.getHours() + 1));
  }
  return { slotMinTime: `${String(from).padStart(2, '0')}:00:00`, slotMaxTime: `${String(to).padStart(2, '0')}:00:00` };
}
// The planner is redrawn after every change, so the open tab, calendar view and day outlive the DOM.
const planner_view: { tab: string; calendar: string; date: Date | null; day: Date | null } = { tab: 'list', calendar: 'dayGridMonth', date: null, day: null };

function init_planner_tabs(root: HTMLElement): Cleanup {
  const list = root.querySelector('[data-studio-panel="list"]') as HTMLElement | null;
  const calendar_root = root.querySelector('[data-studio-calendar]') as HTMLElement | null;
  const list_el = root.querySelector('.studio-tablist') as HTMLElement | null;
  const triggers = [...root.querySelectorAll('[data-studio-tab]')] as HTMLButtonElement[];
  const panels = [...root.querySelectorAll('[data-studio-panel]')] as HTMLElement[];
  const id = 'studio-planner-tabs';
  let machine: any = null;
  let calendar: any = null;
  let calendar_frame = 0;
  let fallback = false;
  const indicator = root.querySelector('[data-studio-indicator]') as HTMLElement | null;
  const day_root = root.querySelector('[data-studio-day]') as HTMLElement | null;

  const show_day = (value: Date) => {
    const day = day_start(value), key = day_key(day);
    if (planner_view.day && day_key(planner_view.day) !== key) day_root?.classList.add('is-changed');
    planner_view.day = day;
    calendar_root?.querySelectorAll('[data-date]').forEach(cell => cell.classList.toggle('is-picked', cell.getAttribute('data-date') === key));
    if (!day_root) return;
    const clock = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const rows = planner_events().filter(event => day_key(event.start) === key).sort((a, b) => a.start - b.start);
    day_root.innerHTML = `<h3>${esc(day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>${rows.length ? `<ul>${rows.map(event => `<li class="${event.className}"><time>${esc(clock(event.start))}${event.end ? ` – ${esc(clock(event.end))}` : ''}</time><span><strong>${esc(event.title)}</strong><small>${esc(event.extendedProps.detail)}</small></span></li>`).join('')}</ul>` : '<p>Nothing planned for this day.</p>'}`;
  };

  const ensure_calendar = () => {
    if (!calendar_root || !calendar_root.isConnected) return;
    if (calendar) { try { calendar.updateSize(); } catch {} return; }
    if (calendar_root.dataset.studioCalendarFailed === '1') return;
    try {
      const events = planner_events();
      calendar = new Calendar(calendar_root, {
        plugins: [fcClassicTheme],
        initialView: planner_view.calendar,
        initialDate: planner_view.date ?? planner_initial_date(events),
        ...planner_hours(events),
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listMonth' },
        height: 'auto',
        fixedWeekCount: false,
        firstDay: 1,
        nowIndicator: true,
        eventDisplay: 'block',
        dayMaxEvents: 3,
        events,
        allDaySlot: false,
        navLinks: true,
        navLinkDayClick: (date: Date) => show_day(date),
        dateClick: (info: any) => show_day(info.date),
        eventClick: (info: any) => { if (info.event.start) show_day(info.event.start); },
        dayCellClass: (info: any) => info.isToday ? 'studio-today' : '',
        datesSet: (info: any) => {
          planner_view.calendar = info.view.type;
          calendar_root.dataset.view = info.view.type;
          planner_view.date = info.view.calendar.getDate();
          raf(() => { if (calendar && planner_view.day) show_day(planner_view.day); });
        },
        eventDidMount: (info: any) => {
          const detail = info.event?.extendedProps?.detail;
          if (detail) info.el.setAttribute('title', `${info.event.title} — ${detail}`);
        }
      });
      calendar.render();
      show_day(planner_view.day ?? planner_initial_date(events));
    } catch (error) {
      console.warn('[studio-ui] calendar failed', error);
      calendar = null;
      calendar_root.dataset.studioCalendarFailed = '1';
      calendar_root.innerHTML = '<p class="studio-fallback">Calendar view is unavailable right now. The list above still has your tasks.</p>';
    }
  };
  const schedule_calendar = () => {
    if (calendar_frame) cancelAnimationFrame(calendar_frame);
    calendar_frame = raf(() => { calendar_frame = 0; ensure_calendar(); });
  };

  const select_fallback = (value: string) => {
    const active = value === 'calendar' ? 'calendar' : 'list';
    planner_view.tab = active;
    triggers.forEach(trigger => {
      const on = trigger.dataset.studioTab === active;
      trigger.classList.toggle('is-active', on);
      trigger.setAttribute('aria-selected', String(on));
      trigger.tabIndex = on ? 0 : -1;
    });
    panels.forEach(panel => {
      const on = panel.dataset.studioPanel === active;
      panel.hidden = !on;
    });
    if (active === 'calendar') schedule_calendar();
  };

  const enable_fallback = () => {
    if (fallback) return;
    fallback = true;
    triggers.forEach(trigger => trigger.addEventListener('click', () => select_fallback(trigger.dataset.studioTab || 'list')));
    select_fallback(planner_view.tab);
  };

  const apply = () => {
    if (fallback) return;
    const api = tabs.connect(machine.service, normalizeProps);
    spreadProps(root, api.getRootProps(), id);
    if (list_el) spreadProps(list_el, api.getListProps(), id);
    triggers.forEach(trigger => spreadProps(trigger, api.getTriggerProps({ value: trigger.dataset.studioTab || '' }), id));
    panels.forEach(panel => spreadProps(panel, api.getContentProps({ value: panel.dataset.studioPanel || '' }), id));
    if (indicator) spreadProps(indicator, api.getIndicatorProps(), id);
    const value = String(api.value || 'list');
    if (planner_view.tab !== value) root.classList.add('is-switched');
    planner_view.tab = value;
    triggers.forEach(trigger => trigger.classList.toggle('is-active', trigger.dataset.studioTab === value));
    if (value === 'calendar') schedule_calendar();
  };

  try {
    machine = new VanillaMachine(tabs.machine, { id, defaultValue: planner_view.tab });
    machine.subscribe(() => {
      if (fallback) return;
      try { apply(); } catch (error) { console.warn('[studio-ui] tabs update failed', error); enable_fallback(); }
    });
    machine.start();
    apply();
  } catch (error) {
    console.warn('[studio-ui] tabs failed', error);
    enable_fallback();
  }
  if (!fallback && !root.querySelector('[data-selected]')) {
    // If a future Zag version changes selectors, make sure the first view still works.
    const selected = triggers.find(trigger => trigger.getAttribute('aria-selected') === 'true' || trigger.dataset.selected !== undefined);
    if (!selected) {
      try { machine?.send({ type: 'SET_VALUE', value: 'list' }); } catch {}
    }
  }

  return () => {
    if (calendar_frame) cancelAnimationFrame(calendar_frame);
    try { calendar?.destroy(); } catch {}
    calendar = null;
    try { machine?.stop(); } catch {}
    machine = null;
  };
}

function syncPlanner() {
  const form = document.getElementById('taskForm');
  if (!form) { unmount('planner'); return; }
  let root = document.querySelector('#main [data-studio-planner]') as HTMLElement | null;
  if (!root) {
    const list = document.querySelector('#main .list:not(#libraryList)');
    if (!list || !list.parentElement) { unmount('planner'); return; }
    root = document.createElement('div');
    root.className = 'studio-planner-tabs';
    root.dataset.studioPlanner = '';
    root.innerHTML = `<div class="studio-tablist" role="tablist" aria-label="Planner view"><span class="studio-tab-indicator" data-studio-indicator></span><button type="button" class="studio-tab is-active" role="tab" data-studio-tab="list">List</button><button type="button" class="studio-tab" role="tab" data-studio-tab="calendar">Calendar</button></div><div class="studio-tabpanel" data-studio-panel="list"></div><div class="studio-tabpanel studio-calendar-panel" data-studio-panel="calendar"><div class="studio-calendar" data-studio-calendar></div><div class="studio-calendar-key"><span class="is-due">Deadline</span><span class="is-study">Study time</span></div><section class="studio-day" data-studio-day aria-live="polite" aria-label="Selected day"></section></div>`;
    const list_panel = root.querySelector('[data-studio-panel="list"]');
    list.replaceWith(root);
    list_panel?.appendChild(list);
  }
  mount('planner', root, () => init_planner_tabs(root as HTMLElement));
}

/* ------------------------------------------------------------------ */
/* Mind map: Markmap                                                   */
/* ------------------------------------------------------------------ */
function syncMindmap() {
  const mindmap = document.querySelector('#main .mindmap') as HTMLElement | null;
  const actions = document.querySelector('#main .map-actions');
  if (!mindmap || !actions) { unmount('markmap'); return; }
  const map = read(() => generated_map, null);
  if (!map || !Array.isArray(map.branches) || !map.branches.length) { unmount('markmap'); return; }
  const narrow = window.innerWidth < 900;
  let panel = document.querySelector('#main .studio-markmap') as HTMLElement | null;
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'studio-markmap';
    panel.setAttribute('aria-label', 'Interactive concept map');
    panel.innerHTML = `<div class="studio-markmap-head"><div><strong>Interactive view</strong><small>${narrow ? 'Drag to pan · pinch to zoom · tap a dot to fold' : 'Drag to pan · scroll to zoom · click a dot to fold its branch'}</small></div><div class="studio-markmap-tools"><button type="button" class="action secondary" data-studio-markmap-fit>Fit map</button><button type="button" class="action secondary" data-studio-markmap-expand>Expand all</button></div></div><div class="studio-markmap-canvas"><svg data-studio-markmap-svg role="img" aria-label="Concept map for ${esc(map.topic)}"></svg></div>`;
    const detail = document.querySelector('#main .map-detail');
    (detail || mindmap).after(panel);
  }
  mount('markmap', panel, () => {
    const svg = panel!.querySelector('[data-studio-markmap-svg]') as SVGSVGElement | null;
    if (!svg) return;
    const lines: string[] = [`# ${map.topic || 'Concept map'}`];
    if (!narrow && typeof map.summary === 'string' && map.summary.trim()) {
      for (const line of map.summary.trim().split(/\r?\n/)) lines.push(`> ${line}`);
      lines.push('');
    }
    for (const branch of map.branches) {
      if (!branch || typeof branch !== 'object') continue;
      lines.push(`## ${branch.title || 'Branch'}`);
      if (!narrow && typeof branch.description === 'string' && branch.description.trim()) lines.push(`- ${branch.description.replace(/\s+/g, ' ').trim()}`);
      lines.push('');
    }
    let markmap: any = null;
    try {
      const tree = parse(lines.join('\n')).root;
      markmap = new Markmap(svg, {
        theme: classicTheme.configure({ color: ['#a9c2ff', '#9fd3c7', '#c2b0ef', '#e6b88a', '#8fb7d6', '#d7a5c8'], colorDepth: 0 }),
        colorScheme: 'dark',
        duration: reduced() ? 0 : 260,
        maxWidth: 260,
        spacingVertical: 8,
        spacingHorizontal: 72,
        fitPadding: 18,
        fitMaxScale: 1.1,
        zoom: true,
        pan: true,
        highlight: true
      });
      markmap.zoomBehavior.extent(() => { const box = svg.getBoundingClientRect(); return [[0, 0], [box.width, box.height]]; });
      markmap.setTree(tree);
    } catch (error) {
      console.warn('[studio-ui] markmap failed', error);
      panel!.classList.add('has-error');
      const canvas = panel!.querySelector('.studio-markmap-canvas');
      if (canvas) canvas.innerHTML = '<p class="studio-fallback">Interactive map unavailable. The outline above still works.</p>';
      return;
    }
    let fit_frame = 0;
    const fit = () => {
      try { markmap?.fit(); } catch {}
    };
    const fit_soon = () => {
      if (fit_frame) cancelAnimationFrame(fit_frame);
      fit_frame = raf(() => { fit_frame = 0; fit(); });
    };
    fit_soon();
    let resize_timer = 0;
    const on_resize = () => { clearTimeout(resize_timer); resize_timer = window.setTimeout(fit, 120); };
    window.addEventListener('resize', on_resize);
    const fit_button = panel!.querySelector('[data-studio-markmap-fit]');
    const expand_button = panel!.querySelector('[data-studio-markmap-expand]');
    const on_fit = () => fit();
    const on_expand = () => {
      try { markmap?.expandAll?.(); } catch {}
      fit_soon();
    };
    fit_button?.addEventListener('click', on_fit);
    expand_button?.addEventListener('click', on_expand);
    return () => {
      clearTimeout(resize_timer);
      if (fit_frame) cancelAnimationFrame(fit_frame);
      window.removeEventListener('resize', on_resize);
      fit_button?.removeEventListener('click', on_fit);
      expand_button?.removeEventListener('click', on_expand);
      try { markmap?.destroy?.(); } catch {}
      markmap = null;
    };
  });
}

/* ------------------------------------------------------------------ */
/* Library: Tom Select, Uppy uploads, AutoAnimate                      */
/* ------------------------------------------------------------------ */
const SOURCE_MIMES: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
let scratch_pid = 0;

function enhance_source_select(key: string, selector: string, options: { allowEmptyOption?: boolean; placeholder?: string; minOptions?: number }) {
  const select = document.querySelector(`#main ${selector}`) as HTMLSelectElement | null;
  if (!select || select.disabled || select.options.length < (options.minOptions ?? 2)) { unmount(key); return; }
  mount(key, select, () => {
    const previous = select.value;
    let last = previous;
    const control = new TomSelect(select, {
      create: false,
      maxItems: 1,
      allowEmptyOption: options.allowEmptyOption ?? false,
      placeholder: options.placeholder || 'Choose a task',
      maxOptions: null,
      render: {
        option: (data: any, escape: (value: string) => string) => `<div class="studio-ts-option">${escape(String(data.text || ''))}</div>`,
        item: (data: any, escape: (value: string) => string) => `<div class="studio-ts-item">${escape(String(data.text || ''))}</div>`,
        no_results: () => '<div class="studio-ts-empty">No matching tasks</div>'
      },
      onChange: (value: string) => {
        if (value === last) return;
        last = value;
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    return () => {
      try { control.destroy(); } catch {}
    };
  });
}

function library_upload_section(section: HTMLElement, task: string): Cleanup {
  let box = section.querySelector(':scope > .studio-upload') as HTMLElement | null;
  if (!box) {
    box = document.createElement('div');
    box.className = 'studio-upload';
    box.hidden = true;
    box.innerHTML = '<div class="studio-upload-head"><span>Upload queue</span><button type="button" class="studio-upload-clear" data-studio-upload-clear>Clear</button></div><ul class="studio-upload-list" data-studio-upload-list aria-live="polite"></ul>';
    const drop = section.querySelector('#libraryDrop');
    if (drop) drop.after(box); else section.appendChild(box);
  }
  const list = box.querySelector('[data-studio-upload-list]') as HTMLElement;
  const clear_button = box.querySelector('[data-studio-upload-clear]') as HTMLButtonElement;
  let queue_ctl: any = null;
  try { queue_ctl = autoAnimate(list, { duration: reduced() ? 0 : 160, easing: 'ease-out' }); } catch {}

  const queue = new Map<string, { id: string; name: string; size: number; progress: number; status: string; error?: string }>();
  let finished = 0;
  const format_size = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
  const render_queue = () => {
    box!.hidden = queue.size === 0;
    list.innerHTML = [...queue.values()].map(item => {
      const pct = Math.max(0, Math.min(100, Math.round(item.progress)));
      const failed = Boolean(item.error);
      return `<li class="studio-upload-row${failed ? ' has-error' : ''}${item.status === 'Uploaded' ? ' is-done' : ''}"><div class="studio-upload-copy"><strong>${esc(item.name)}</strong><small>${esc(failed ? item.error : item.status)} · ${format_size(item.size)}</small></div><span class="studio-upload-bar" aria-hidden="true"><i style="width:${pct}%"></i></span></li>`;
    }).join('');
  };
  clear_button.addEventListener('click', () => {
    try { uppy.clear(); } catch {}
    queue.clear();
    render_queue();
  });

  const uppy = new Uppy({ id: `studio-sources-${++scratch_pid}`, autoProceed: false });
  uppy.use(XHRUpload, {
    id: `studio-sources-xhr-${scratch_pid}`,
    endpoint: `/tasks/${encodeURIComponent(task)}/files`,
    method: 'POST',
    bundle: true,
    formData: true,
    fieldName: 'files',
    allowedMetaFields: [],
    timeout: 60000,
    limit: 1
  });
  uppy.on('file-added', (file: any) => {
    queue.set(file.id, { id: file.id, name: String(file.name || 'File'), size: Number(file.size) || 0, progress: 0, status: 'Uploading…' });
    render_queue();
  });
  uppy.on('upload-progress', (file: any, progress: any) => {
    const item = queue.get(file.id);
    if (!item) return;
    item.progress = progress?.bytesTotal ? (Number(progress.bytesUploaded) / Number(progress.bytesTotal)) * 100 : 0;
    item.status = `Uploading… ${Math.round(item.progress)}%`;
    render_queue();
  });
  uppy.on('upload-success', (file: any) => {
    const item = queue.get(file.id);
    if (!item) return;
    item.progress = 100;
    item.status = 'Uploaded';
    render_queue();
  });
  uppy.on('upload-error', (file: any, error: any) => {
    const item = queue.get(file.id);
    if (!item) return;
    const status = Number(error?.request?.status);
    item.error = status === 409 ? 'Source storage is full or this task reached its file limit.' : 'Upload failed. Check the file and try again.';
    item.status = item.error;
    render_queue();
  });
  uppy.on('complete', (result: any) => {
    const successful = Array.isArray(result?.successful) ? result.successful.length : 0;
    const failed = Array.isArray(result?.failed) ? result.failed.length : 0;
    if (!successful) return;
    finished++;
    void (async () => {
      try { await load_tasks(); } catch {}
      if (route() === 'library') {
        try { render({ keep: true }); } catch {}
      }
      notify(`Uploaded ${successful} file${successful === 1 ? '' : 's'}${failed ? ` · ${failed} failed` : ''}.`);
    })();
  });

  const add_source_files = (files: File[]) => {
    if (!files.length) return;
    if (files.length > 4) { notify('Choose up to 4 files at a time.'); return; }
    const accepted: { file: File; mime: string }[] = [];
    for (const file of files) {
      const ext = String(file.name.split('.').pop() || '').toLowerCase();
      const mime = SOURCE_MIMES[ext];
      if (!mime || !file.size || file.size > 1048576) {
        notify('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.');
        return;
      }
      accepted.push({ file, mime });
    }
    if (queue.size + accepted.length > 4) { notify('Choose up to 4 files at a time.'); return; }
    for (const { file, mime } of accepted) {
      try {
        const data = new File([file], file.name, { type: mime });
        uppy.addFile({ name: file.name, type: mime, data });
      } catch (error: any) {
        notify(error?.message || 'Could not add that file.');
      }
    }
    if (uppy.getFiles().length) {
      render_queue();
      void uppy.upload().catch(() => {});
    }
  };

  const open_picker = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.pdf,.docx,.txt,.md';
    input.addEventListener('change', () => {
      const files = input.files ? Array.from(input.files) : [];
      input.remove();
      add_source_files(files);
    }, { once: true });
    input.addEventListener('cancel', () => input.remove(), { once: true });
    input.click();
  };

  const can_upload = () => section.isConnected && route() === 'library' && !read(() => tasks_busy, false) && read(() => source_task, '') === task;
  const click_capture = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('[data-action="add-source"]');
    if (!button || !can_upload()) return;
    event.preventDefault();
    event.stopPropagation();
    open_picker();
  };
  const drop_target = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    return target.closest('#libraryDrop');
  };
  const drag_over = (event: DragEvent) => {
    if (!can_upload()) return;
    const drop = drop_target(event);
    if (!drop) return;
    event.preventDefault();
    event.stopPropagation();
    drop.classList.add('dragging');
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };
  const drag_leave = (event: DragEvent) => {
    const drop = drop_target(event);
    if (!drop) return;
    if (!event.relatedTarget || !(event.relatedTarget instanceof Node) || !drop.contains(event.relatedTarget)) drop.classList.remove('dragging');
  };
  const drop_handler = (event: DragEvent) => {
    if (!can_upload()) return;
    const drop = drop_target(event);
    if (!drop) return;
    event.preventDefault();
    event.stopPropagation();
    drop.classList.remove('dragging');
    add_source_files(event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : []);
  };
  document.addEventListener('click', click_capture, true);
  document.addEventListener('dragover', drag_over, true);
  document.addEventListener('dragleave', drag_leave, true);
  document.addEventListener('drop', drop_handler, true);

  return () => {
    document.removeEventListener('click', click_capture, true);
    document.removeEventListener('dragover', drag_over, true);
    document.removeEventListener('dragleave', drag_leave, true);
    document.removeEventListener('drop', drop_handler, true);
    try { queue_ctl?.destroy?.(); } catch {}
    try { uppy.destroy(); } catch {}
  };
}

function syncLibrary() {
  const shell = document.querySelector('#main .sources-shell') as HTMLElement | null;
  if (!shell) { unmount('tom-source-task'); unmount('tom-source-filter'); unmount('library-list'); unmount('library-upload'); return; }

  enhance_source_select('tom-source-task', '#sourceTask', { allowEmptyOption: true, placeholder: 'Choose a task', minOptions: 2 });
  enhance_source_select('tom-source-filter', '#sourceTaskFilter', { placeholder: 'All tasks', minOptions: 2 });

  const list = document.getElementById('libraryList');
  mount('library-list', list, () => {
    list?.setAttribute('data-studio-auto-animate', '');
    let ctl: any = null;
    try { ctl = autoAnimate(list, { duration: reduced() ? 0 : 160, easing: 'ease-out' }); } catch {}
    return () => { try { ctl?.destroy?.(); } catch {} };
  });

  const intake = shell.querySelector('.source-intake') as HTMLElement | null;
  const task = String(read(() => source_task, '') || '');
  if (intake && task) mount('library-upload', intake, () => library_upload_section(intake, task));
  else unmount('library-upload');
}

/* ------------------------------------------------------------------ */
/* Podcast: Wavesurfer.js waveform with the existing audio element     */
/* ------------------------------------------------------------------ */
function syncPodcast() {
  const audio = document.getElementById('podcastAudio') as HTMLAudioElement | null;
  const info = audio?.closest('.audio-info') as HTMLElement | null;
  if (!audio || !info) { unmount('wavesurfer'); return; }
  let host = info.querySelector(':scope > .studio-wave') as HTMLElement | null;
  if (!host) {
    host = document.createElement('div');
    host.className = 'studio-wave';
    host.dataset.studioWave = '';
    host.innerHTML = '<div class="studio-wave-head"><span>Waveform</span><small data-studio-wave-status>Loading audio…</small></div><div class="studio-wave-track" data-studio-wave-track></div>';
    const console_el = info.querySelector(':scope > .am-audio-console');
    (console_el || audio).before(host);
  }
  mount('wavesurfer', host, () => {
    const track = host!.querySelector('[data-studio-wave-track]') as HTMLElement;
    const status = host!.querySelector('[data-studio-wave-status]') as HTMLElement;
    const src = audio.getAttribute('src') || audio.currentSrc || '';
    if (!src || !track) { host!.classList.add('has-error'); status.textContent = 'Waveform unavailable'; return; }
    let wavesurfer: any = null;
    try {
      wavesurfer = WaveSurfer.create({
        container: track,
        url: src,
        media: audio,
        height: 62,
        waveColor: '#3a3a42',
        progressColor: '#e6e6ea',
        cursorColor: '#e2e8ff',
        cursorWidth: 2,
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        normalize: true,
        dragToSeek: true,
        backend: 'MediaElement',
        hideScrollbar: true
      });
      const rate = Number(read(() => podcast_rate, 1));
      wavesurfer.on('loading', (percent: number) => { status.textContent = `Loading audio… ${Math.round(Number(percent) || 0)}%`; });
      wavesurfer.on('ready', () => {
        try { if (Number.isFinite(rate) && rate > 0) wavesurfer.setPlaybackRate(rate); } catch {}
        status.textContent = 'Drag to seek';
        host!.classList.add('is-ready');
      });
      wavesurfer.on('play', () => host!.classList.add('is-playing'));
      wavesurfer.on('pause', () => host!.classList.remove('is-playing'));
      wavesurfer.on('finish', () => host!.classList.remove('is-playing'));
      wavesurfer.on('error', () => { status.textContent = 'Waveform unavailable'; host!.classList.add('has-error'); });
    } catch (error) {
      console.warn('[studio-ui] waveform failed', error);
      host!.classList.add('has-error');
      status.textContent = 'Waveform unavailable';
    }
    return () => { try { wavesurfer?.destroy(); } catch {} wavesurfer = null; };
  });
}

/* ------------------------------------------------------------------ */
/* Video overview: Reveal.js presentation mode                         */
/* ------------------------------------------------------------------ */
let reveal_overlay: HTMLElement | null = null;
let reveal_instance: any = null;
let reveal_cleanup: Cleanup | null = null;

function close_reveal() {
  if (!reveal_overlay) return;
  const old = reveal_overlay;
  reveal_overlay = null;
  try { reveal_instance?.destroy(); } catch {}
  reveal_instance = null;
  try { reveal_cleanup?.(); } catch {}
  reveal_cleanup = null;
  old.remove();
  const trigger = document.querySelector('#main [data-studio-present]');
  if (trigger instanceof HTMLElement && trigger.isConnected) { try { trigger.focus({ preventScroll: true }); } catch {} }
}

async function open_reveal() {
  const data = read(() => video_data, null);
  if (!data || !Array.isArray(data.slides) || !data.slides.length) { notify('Generate a video overview first.'); return; }
  if (reveal_overlay) close_reveal();
  const overlay = document.createElement('div');
  overlay.className = 'studio-reveal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `${data.title || 'Video overview'} presentation`);
  const slides = data.slides.map((slide: any, index: number) => {
    const bullets = Array.isArray(slide?.bullets) ? slide.bullets : [];
    return `<section class="studio-reveal-slide" aria-label="Slide ${index + 1} of ${data.slides.length}"><p class="studio-reveal-kicker">${esc(slide?.visual || `Slide ${index + 1}`)}</p><h2>${esc(slide?.title || `Slide ${index + 1}`)}</h2><ul>${bullets.map((bullet: any) => `<li>${esc(bullet)}</li>`).join('')}</ul>${slide?.narration ? `<p class="studio-reveal-narration">${esc(slide.narration)}</p>` : ''}</section>`;
  }).join('');
  overlay.innerHTML = `<div class="studio-reveal-bar"><div><strong>${esc(data.title || 'Video overview')}</strong><small>${data.slides.length} slide${data.slides.length === 1 ? '' : 's'} · presentation view</small></div><button type="button" class="action secondary studio-reveal-close" data-studio-reveal-close>Exit presentation</button></div><div class="reveal studio-reveal-deck"><div class="slides">${slides}</div></div>`;
  document.body.appendChild(overlay);
  reveal_overlay = overlay;

  const deck = overlay.querySelector('.studio-reveal-deck') as HTMLElement;
  const on_key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close_reveal();
  };
  const close_button = overlay.querySelector('[data-studio-reveal-close]');
  const on_close = () => close_reveal();
  overlay.addEventListener('keydown', on_key, true);
  close_button?.addEventListener('click', on_close);
  reveal_cleanup = () => {
    overlay.removeEventListener('keydown', on_key, true);
    close_button?.removeEventListener('click', on_close);
  };

  try {
    const vw = Math.max(320, window.innerWidth || 1280);
    const deck_height = Math.max(360, (window.innerHeight || 800) - overlay.querySelector('.studio-reveal-bar')!.getBoundingClientRect().height);
    const compact = vw <= 900;
    const instance = new Reveal(deck, {
      embedded: true,
      hash: false,
      controls: true,
      progress: true,
      center: true,
      width: compact ? Math.round(vw * 0.96) : 1180,
      height: compact ? Math.round(deck_height * 0.94) : 680,
      margin: compact ? 0.03 : 0.08,
      transition: reduced() ? 'none' : 'fade',
      backgroundTransition: 'none',
      keyboard: true,
      touch: true,
      overview: true,
      help: true,
      slideNumber: false
    });
    reveal_instance = instance;
    await instance.initialize();
    const start = Math.max(0, Math.min(data.slides.length - 1, Number(read(() => video_index, 0)) || 0));
    if (start > 0) instance.slide(start);
  } catch (error) {
    console.warn('[studio-ui] reveal failed', error);
    overlay.classList.add('has-error');
    const deck_el = overlay.querySelector('.studio-reveal-deck');
    if (deck_el) deck_el.innerHTML = slides;
  }
  if (overlay.isConnected && close_button instanceof HTMLElement) { try { close_button.focus({ preventScroll: true }); } catch {} }
}

function syncVideo() {
  const stage = document.querySelector('#main .video-stage');
  const actions = document.querySelector('#main .studio-actions') as HTMLElement | null;
  if (!stage || !actions) { unmount('reveal-button'); return; }
  let button = actions.querySelector('[data-studio-present]') as HTMLButtonElement | null;
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'action secondary';
    button.dataset.studioPresent = '';
    button.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8.5 13.5 3l-3 10-2.2-4.2Z"/></svg><span>Present</span>';
    actions.prepend(button);
  }
  mount('reveal-button', actions, () => {
    const live_button = actions.querySelector('[data-studio-present]') as HTMLButtonElement | null;
    const onClick = () => { void open_reveal(); };
    live_button?.addEventListener('click', onClick);
    return () => live_button?.removeEventListener('click', onClick);
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */
let sync_timer = 0;
let observer: MutationObserver | null = null;
let workspace_ready = false;
let tour_started = false;
const TOUR_KEY = 'pagelm.workspace-tour.v1';

function startWorkspaceTour() {
  const visible = (selector: string) => [...document.querySelectorAll(selector)]
    .find(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
    }) as HTMLElement | undefined;
  const mobile = Boolean(document.getElementById('mobileNav')?.getClientRects().length);
  const navSide = mobile ? 'top' : 'right';
  const nav = (name: string) => visible(`#mobileNav [data-route="${name}"]`) || visible(`[data-route="${name}"]`);
  const settings = visible('[data-route="settings"], [data-action="settings"]');
  const steps = [
    { element: visible('.composer') || visible('#main'), popover: { title: 'Welcome to PageLM', description: 'Ask a question, paste your notes or attach a file. Answers build into a lesson you can study from.', side: 'top', align: 'start' } },
    { element: visible('[data-model-switcher]'), popover: { title: 'Choose a model', description: 'Switch the AI model for this chat whenever you like.', side: 'top', align: 'start' } },
    { element: nav('history'), popover: { title: 'Sessions', description: 'Every conversation is kept here, ready to pick up again.', side: navSide, align: 'start' } },
    { element: nav('library'), popover: { title: 'Sources', description: 'Add PDFs and notes, then turn any of them into a quiz, flashcards or notes.', side: navSide, align: 'start' } },
    { element: nav('practice'), popover: { title: 'Studio', description: 'SmartNotes, reports, podcasts, mind maps, practice exams and your homework planner.', side: navSide, align: 'start' } },
    { element: visible('[data-action="search"]'), popover: { title: 'Find anything', description: 'Search sessions, sources and tools from any page.', side: 'bottom', align: 'end' } },
    { element: settings || visible('#workspaceBar button'), popover: { title: 'Make it yours', description: `${settings ? 'Connect' : 'Open Settings from this menu to connect'} providers, add instructions and change the layout. You can replay this tour from there.`, side: settings ? 'top' : 'bottom', align: 'start' } }
  ].filter(step => step.element) as any[];
  if (!steps.length) return false;
  try {
    const tour = driver({
      steps,
      showProgress: true,
      animate: !reduced(),
      allowClose: true,
      overlayColor: '#000',
      overlayOpacity: 0.74,
      stagePadding: 6,
      stageRadius: 12,
      popoverClass: 'studio-tour-popover',
      progressText: '{{current}} of {{total}}',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
      closeBtnLabel: 'Skip tour',
      onPopoverRender: popover => {
        if (tour.isLastStep()) return;
        if (tour.isFirstStep()) popover.previousButton.remove();
        const skip = document.createElement('button');
        skip.type = 'button';
        skip.className = 'driver-popover-footer-btn studio-tour-skip';
        skip.textContent = 'Skip tour';
        skip.addEventListener('click', () => tour.destroy());
        popover.footerButtons.prepend(skip);
      },
      onDestroyed: () => { try { localStorage.setItem(TOUR_KEY, 'done'); } catch {} }
    });
    tour.drive();
    return true;
  } catch (error) {
    console.warn('[studio-ui] workspace tour failed', error);
    return false;
  }
}

function syncWorkspaceTour() {
  let seen = false;
  try { seen = localStorage.getItem(TOUR_KEY) === 'done'; } catch {}
  const setupOpen = read(() => setup_required_flag && !setup_skipped && !setup_complete, true);
  if (tour_started || !shouldStartTour({ ready: workspace_ready, setupOpen, seen })) return;
  if (!document.getElementById('main')?.children.length || !document.getElementById('overlay')?.hasAttribute('hidden')) return;
  tour_started = startWorkspaceTour();
}

function prune_mounted() {
  for (const [key, entry] of [...mounted]) {
    if (!entry.root.isConnected) unmount(key);
  }
}
function sync() {
  prune_mounted();
  for (const [key, fn] of [['hub', syncHub], ['planner', syncPlanner], ['library', syncLibrary], ['markmap', syncMindmap], ['podcast', syncPodcast], ['video', syncVideo]] as [string, () => void][]) {
    try { fn(); } catch (error) { console.warn('[studio-ui] sync failed', key, error); }
  }
  syncWorkspaceTour();
}
function schedule() {
  if (sync_timer) return;
  sync_timer = window.setTimeout(() => { sync_timer = 0; sync(); }, 30);
}
function start() {
  const main = document.getElementById('main');
  if (!main || typeof MutationObserver !== 'function') return;
  if (!observer) {
    observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList' && (mutation.addedNodes.length || mutation.removedNodes.length)) { schedule(); return; }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  sync();
  const workspace = read(() => ready, null);
  if (workspace) workspace.then(() => { workspace_ready = true; schedule(); }).catch(() => {});
}
document.addEventListener('click', event => {
  if (!(event.target as Element | null)?.closest?.('[data-action="workspace-tour"]')) return;
  go('learn');
  raf(() => { if (!startWorkspaceTour()) notify('Could not start the tour.'); });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
