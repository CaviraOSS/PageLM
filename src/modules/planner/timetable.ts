import { normalize_time, window_minutes, type budget_task, type slot } from './scheduler.ts';

export type routine_kind = 'routine' | 'class';
export type planner_routine = {
  id: string;
  title: string;
  course: string | null;
  kind: routine_kind;
  daysOfWeek: number[];
  date: string | null;
  startTime: string;
  endTime: string;
  durationMins: number;
  location: string | null;
  active: boolean;
  createdAt: number;
  updatedAt: number;
};

export type routine_input = {
  title: string;
  course?: string | null;
  kind?: routine_kind;
  daysOfWeek?: number[];
  date?: string | null;
  startTime: string;
  endTime?: string;
  durationMins?: number;
  location?: string | null;
};

export type timetable_parse = { entries: routine_input[]; format: 'csv' | 'ics'; warnings: string[] };

const DAY_NAMES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const DAY_PATTERN = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday|day)?\b/gi;

const day_number = (value: string): number | null => {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  if (/^(mo|mon|monday|1)$/.test(text)) return 1;
  if (/^(tu|tue|tues|tuesday|2)$/.test(text)) return 2;
  if (/^(we|wed|wednesday|3)$/.test(text)) return 3;
  if (/^(th|thu|thur|thurs|thursday|4)$/.test(text)) return 4;
  if (/^(fr|fri|friday|5)$/.test(text)) return 5;
  if (/^(sa|sat|saturday|6)$/.test(text)) return 6;
  if (/^(su|sun|sunday|0|7)$/.test(text)) return 7;
  return null;
};

const parse_days = (value: string): number[] => {
  const days = new Set<number>();
  for (const part of value.split(/[,;/|]+/)) {
    const single = day_number(part);
    if (single) days.add(single);
  }
  if (!days.size) {
    for (const match of value.matchAll(DAY_PATTERN)) {
      const number = day_number(match[1]);
      if (number) days.add(number);
    }
  }
  return [...days].sort((a, b) => a - b);
};

const normalize_date = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (match) {
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(trimmed);
  if (match) {
    const first = Number(match[1]), second = Number(match[2]), year = Number(match[3]);
    const day = first > 12 ? first : second, month = first > 12 ? second : first;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return null;
};

const parse_time_range = (startRaw: string, endRaw: string, durationRaw: string): { startTime: string; endTime: string; durationMins: number } | null => {
  let startText = startRaw.trim(), endText = endRaw.trim();
  if (!endText && /[-–]/.test(startText)) {
    const parts = startText.split(/[-–]/);
    if (parts.length === 2) { startText = parts[0]; endText = parts[1]; }
  }
  const startTime = normalize_time(startText);
  if (!startTime) return null;
  let endTime = endText ? normalize_time(endText) : null;
  const duration = Number(durationRaw);
  if (!endTime && Number.isFinite(duration) && duration > 0) {
    const [hours, mins] = startTime.split(':').map(Number);
    const total = Math.min(24 * 60, hours * 60 + mins + Math.round(duration));
    endTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  if (!endTime) return null;
  const minutes = window_minutes(startTime, endTime);
  if (!minutes) return null;
  return { startTime, endTime, durationMins: minutes };
};

const split_csv_line = (line: string, delimiter: string): string[] => {
  const cells: string[] = [];
  let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (line[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === delimiter) { cells.push(cell); cell = ''; }
    else if (char === '"' && !cell.trim()) { cell = ''; quoted = true; }
    else cell += char;
  }
  cells.push(cell);
  return cells.map(item => item.trim());
};

const header_map = (cells: string[]): Record<string, number> => {
  const map: Record<string, number> = {};
  cells.forEach((raw, index) => {
    const name = raw.trim().toLowerCase().replace(/[\s_-]+/g, '_');
    if (/^(title|subject|class|course|name|event|period|topic)$/.test(name) && map.title === undefined) map.title = index;
    else if (/^(day|weekday|days)$/.test(name)) map.day = index;
    else if (/^(date|day_date|calendar_date)$/.test(name)) map.date = index;
    else if (/^(start|start_time|from|begins|time)$/.test(name)) map.start = index;
    else if (/^(end|end_time|to|finishes)$/.test(name)) map.end = index;
    else if (/^(duration|duration_mins|duration_minutes|mins|minutes|length)$/.test(name)) map.duration = index;
    else if (/^(course|subject_name|unit)$/.test(name) && map.course === undefined) map.course = index;
    else if (/^(location|room|venue|place)$/.test(name)) map.location = index;
    else if (/^(kind|type)$/.test(name)) map.kind = index;
  });
  return map;
};

export const parse_timetable_csv = (text: string): timetable_parse => {
  const warnings: string[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  if (!lines.length) return { entries: [], format: 'csv', warnings: ['empty timetable'] };
  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const first = split_csv_line(lines[0], delimiter);
  let map = header_map(first);
  let rows = lines.slice(1).map(line => split_csv_line(line, delimiter));
  if (map.title === undefined || map.start === undefined) {
    map = { title: 0, day: 1, start: 2, end: 3 };
    if (first.some(cell => /\d{4}-\d{2}-\d{2}|\d{2}[/.]\d{2}[/.]\d{4}/.test(cell)) || first.some(cell => /^\d{1,2}[:.]\d{2}/.test(cell))) rows = [first, ...rows];
    else warnings.push('No header row detected; assuming columns: title, day, start, end');
  } else if (map.day === undefined && map.date === undefined) {
    map.day = 1;
  }
  const entries: routine_input[] = [];
  rows.forEach((cells, index) => {
    const title = (cells[map.title] || '').trim();
    if (!title) return;
    const range = parse_time_range(cells[map.start] || '', map.end !== undefined ? cells[map.end] || '' : '', map.duration !== undefined ? cells[map.duration] || '' : '');
    if (!range) { warnings.push(`Row ${index + 2}: missing or invalid start/end time`); return; }
    const date = map.date !== undefined ? normalize_date(cells[map.date] || '') : null;
    const days = map.day !== undefined ? parse_days(cells[map.day] || '') : [];
    if (map.date !== undefined && (cells[map.date] || '').trim() && !date) { warnings.push(`Row ${index + 2}: invalid date`); return; }
    if (!date && !days.length) {
      if (map.day !== undefined && (cells[map.day] || '').trim()) { warnings.push(`Row ${index + 2}: invalid day`); return; }
      warnings.push(`Row ${index + 2}: needs a day or date`); return;
    }
    const kindRaw = map.kind !== undefined ? (cells[map.kind] || '').toLowerCase() : '';
    const kind: routine_kind = /routine|study|revision/.test(kindRaw) ? 'routine' : 'class';
    entries.push({
      title: title.slice(0, 200),
      course: map.course !== undefined ? (cells[map.course] || '').slice(0, 120) || null : null,
      kind,
      daysOfWeek: date ? [] : days,
      date,
      ...range,
      location: map.location !== undefined ? (cells[map.location] || '').slice(0, 120) || null : null
    });
  });
  if (!entries.length && !warnings.length) warnings.push('no timetable rows found');
  return { entries: entries.slice(0, 500), format: 'csv', warnings: warnings.slice(0, 20) };
};

const parse_ics_datetime = (value: string): { date: string; time: string | null; allDay: boolean } | null => {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?/.exec(value.trim());
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  if (!match[4]) return { date, time: null, allDay: true };
  return { date, time: `${match[4]}:${match[5]}`, allDay: false };
};

const parse_duration = (value: string): number | null => {
  const match = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!match) return null;
  const weeks = Number(match[1] || 0), days = Number(match[2] || 0), hours = Number(match[3] || 0), mins = Number(match[4] || 0), secs = Number(match[5] || 0);
  const total = weeks * 7 * 1440 + days * 1440 + hours * 60 + mins + Math.ceil(secs / 60);
  return total > 0 ? total : null;
};

const ics_unescape = (value: string) => value.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();

export const parse_timetable_ics = (text: string): timetable_parse => {
  const warnings: string[] = [];
  const unfolded = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  const blocks = [...unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/gi)].map(match => match[1]);
  const entries: routine_input[] = [];
  for (const [index, block] of blocks.entries()) {
    const props = new Map<string, string>();
    for (const line of block.split('\n')) {
      const colon = line.indexOf(':');
      if (colon === -1) continue;
      const key = line.slice(0, colon).split(';')[0].trim().toUpperCase();
      if (!props.has(key)) props.set(key, line.slice(colon + 1).trim());
    }
    const summary = ics_unescape(props.get('SUMMARY') || '').replace(/\s+/g, ' ').trim();
    const start = parse_ics_datetime(props.get('DTSTART') || '');
    if (!summary || !start || !start.time) { if (summary || props.get('DTSTART')) warnings.push(`Event ${index + 1}: missing summary or start time`); continue; }
    let endTime = parse_ics_datetime(props.get('DTEND') || '')?.time || null;
    if (!endTime) {
      const duration = props.get('DURATION') ? parse_duration(props.get('DURATION') || '') : null;
      if (duration) {
        const [hours, mins] = start.time.split(':').map(Number);
        const total = Math.min(24 * 60, hours * 60 + mins + duration);
        endTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
      }
    }
    if (!endTime) endTime = `${String(Math.min(23, Number(start.time.split(':')[0]) + 1)).padStart(2, '0')}:${start.time.split(':')[1]}`;
    const minutes = window_minutes(start.time, endTime);
    if (!minutes) { warnings.push(`Event ${index + 1}: invalid time range`); continue; }
    const rrule = props.get('RRULE') || '';
    const byday = /BYDAY=([^;]+)/i.exec(rrule)?.[1] || '';
    let days: number[] = [];
    if (/FREQ=WEEKLY/i.test(rrule)) {
      days = byday ? byday.split(',').map(item => day_number(item.trim().slice(0, 2))).filter((value): value is number => value !== null) : [iso_weekday(start.date)];
    } else if (/FREQ=DAILY/i.test(rrule)) {
      days = [1, 2, 3, 4, 5, 6, 7];
    }
    const date = days.length ? null : start.date;
    const titleParts = summary.split(/\s*[-–:|]\s*/);
    const title = summary.slice(0, 200);
    const location = ics_unescape(props.get('LOCATION') || '').slice(0, 120) || null;
    const course = titleParts.length > 1 && /class|lecture|lab|tutorial|seminar|study/i.test(titleParts[0]) ? titleParts[0].slice(0, 120) : null;
    entries.push({ title, course, kind: 'class', daysOfWeek: days.filter(day => day >= 1 && day <= 7), date, startTime: start.time, endTime, durationMins: minutes, location });
  }
  if (!entries.length && !warnings.length) warnings.push('no calendar events found');
  return { entries: entries.slice(0, 500), format: 'ics', warnings: warnings.slice(0, 20) };
};

const iso_weekday = (date: string) => {
  const parsed = new Date(`${date}T00:00:00Z`);
  const day = parsed.getUTCDay();
  return day === 0 ? 7 : day;
};

export const parse_timetable = (content: string, filename = ''): timetable_parse => {
  const trimmed = content.trim();
  if (!trimmed) return { entries: [], format: filename.toLowerCase().endsWith('.ics') ? 'ics' : 'csv', warnings: ['empty timetable'] };
  if (filename.toLowerCase().endsWith('.ics') || /BEGIN:VCALENDAR/i.test(trimmed)) return parse_timetable_ics(trimmed);
  return parse_timetable_csv(trimmed);
};

const date_key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const routine_occurrence_slots = (routines: planner_routine[], now = new Date(), days = 14): slot[] => {
  const out: slot[] = [];
  const startDay = new Date(now); startDay.setHours(0, 0, 0, 0);
  for (const routine of routines) {
    if (!routine.active) continue;
    for (let offset = 0; offset <= days; offset++) {
      const day = new Date(startDay); day.setDate(day.getDate() + offset);
      const key = date_key(day);
      if (routine.date && routine.date !== key) continue;
      const weekday = day.getDay() === 0 ? 7 : day.getDay();
      if (!routine.date && !routine.daysOfWeek.includes(weekday)) continue;
      const [sh, sm] = routine.startTime.split(':').map(Number);
      const [eh, em] = routine.endTime.split(':').map(Number);
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), sh, sm);
      const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), eh, em);
      if (end <= now || end <= start) continue;
      out.push({ id: `routine:${routine.id}:${key}`, taskId: `routine:${routine.id}`, start: start.toISOString(), end: end.toISOString(), kind: 'focus' });
    }
  }
  return out;
};

const ics_escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const ics_utc = (date: Date) => `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}T${String(date.getUTCHours()).padStart(2, '0')}${String(date.getUTCMinutes()).padStart(2, '0')}${String(date.getUTCSeconds()).padStart(2, '0')}Z`;
const ics_local = (date: Date) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}00`;

export const build_planner_ics = (tasks: budget_task[], routines: planner_routine[], now = new Date()): string => {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PageLM//Smart Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${ics_escape('PageLM Planner')}`
  ];
  const stamp = ics_utc(now);
  for (const task of tasks) {
    const title = task.title || 'Task';
    const due = new Date(task.dueAt);
    if (Number.isFinite(due.getTime()) && task.status !== 'done') {
      const end = new Date(due.getTime() + 15 * 60000);
      lines.push(
        'BEGIN:VEVENT', `UID:pagelm-task-${task.id}@pagelm.local`, `DTSTAMP:${stamp}`,
        `DTSTART:${ics_utc(due)}`, `DTEND:${ics_utc(end)}`,
        `SUMMARY:${ics_escape(`Due: ${title}`)}`,
        `DESCRIPTION:${ics_escape(`${task.estMins} min estimated${task.course ? ` · ${task.course}` : ''}`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${ics_escape(title)}`, 'TRIGGER:-PT30M', 'END:VALARM',
        'END:VEVENT'
      );
    }
    for (const slot of task.plan?.slots || []) {
      const start = new Date(slot.start), end = new Date(slot.end);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) continue;
      lines.push(
        'BEGIN:VEVENT', `UID:pagelm-slot-${slot.id}@pagelm.local`, `DTSTAMP:${stamp}`,
        `DTSTART:${ics_utc(start)}`, `DTEND:${ics_utc(end)}`,
        `SUMMARY:${ics_escape(`${slot.done ? 'Completed study' : 'Study'}: ${title}`)}`,
        `DESCRIPTION:${ics_escape(slot.done ? 'Completed study slot' : 'Planned study slot')}`,
        'END:VEVENT'
      );
    }
  }
  for (const routine of routines) {
    if (!routine.active) continue;
    let firstDate: Date;
    if (routine.date) {
      const [year, month, day] = routine.date.split('-').map(Number);
      firstDate = new Date(year, month - 1, day);
    } else {
      firstDate = new Date(now); firstDate.setHours(0, 0, 0, 0);
      for (let offset = 0; offset < 14; offset++) {
        const candidate = new Date(firstDate); candidate.setDate(candidate.getDate() + offset);
        const weekday = candidate.getDay() === 0 ? 7 : candidate.getDay();
        if (routine.daysOfWeek.includes(weekday)) { firstDate = candidate; break; }
      }
    }
    const [sh, sm] = routine.startTime.split(':').map(Number);
    const [eh, em] = routine.endTime.split(':').map(Number);
    const start = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate(), sh, sm);
    const end = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate(), eh, em);
    lines.push(
      'BEGIN:VEVENT', `UID:pagelm-routine-${routine.id}@pagelm.local`, `DTSTAMP:${stamp}`,
      `DTSTART:${ics_local(start)}`, `DTEND:${ics_local(end)}`,
      `SUMMARY:${ics_escape(routine.title)}`,
      `DESCRIPTION:${ics_escape(`${routine.kind === 'class' ? 'Class timetable block' : 'Recurring study routine'}${routine.course ? ` · ${routine.course}` : ''}`)}`,
      ...(routine.location ? [`LOCATION:${ics_escape(routine.location)}`] : []),
      ...(routine.date ? [] : [`RRULE:FREQ=WEEKLY;BYDAY=${routine.daysOfWeek.map(day => DAY_NAMES[day - 1]).join(',')}`]),
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
};
