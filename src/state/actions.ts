import type { AreaColour } from '../config/colours.ts';
import { AREA_COLOURS } from '../config/colours.ts';
import { addDays } from '../core/dates/dates.ts';
import { del, put, type Area, type Calendar, type CalendarEvent, type Change, type Project, type Task } from '../core/model/types.ts';
import { completeTask, descendants, proposeShift } from '../core/plan/tasks.ts';
import { newId, systemNow } from '../core/util/clock.ts';
import { fmtDate, fmtDay, plural } from '../lib/format.ts';
import { todayNow } from '../lib/today.ts';
import { commit, items } from './planner.ts';
import { select, setUi, useUi } from './ui.ts';

const stamp = () => new Date(systemNow()).toISOString();

export const newTask = (over: Partial<Task>): Task => ({
  id: newId(), title: '', notes: '', projectId: null, areaId: null, parentId: null, status: 'todo', doneAt: null, someday: false,
  when: null, at: null, durationMin: null, due: null, blockedBy: [], eventIds: [], repeat: null, order: systemNow(), createdAt: stamp(), ...over,
});

export function addTask(over: Partial<Task>, label?: string): Task {
  const t = newTask(over);
  commit([put('task', t)], label);
  return t;
}

/** Saves edits to a task. When a new date or link leaves a task starting before what it waits for, offers to move it. */
export function editTask(id: string, patch: Partial<Task>, label?: string) {
  const all = items().task;
  const before = all[id];
  if (!before) return;
  const after: Task = { ...before, ...patch };
  if (!after.when) after.at = null;
  const base = after.when ?? after.due;
  if (after.repeat && !base) after.repeat = null;
  else if (after.repeat && base !== (before.when ?? before.due)) after.repeat = { ...after.repeat, anchor: base! };
  if (!commit([put('task', after)], label)) return;
  const next = { ...all, [id]: after };
  const linked = after.blockedBy.find((b) => !before.blockedBy.includes(b));
  const cause = linked ?? (after.when !== before.when || after.due !== before.due ? id : null);
  const shifts = cause ? proposeShift(cause, next) : [];
  if (shifts.length) setUi({ shift: { title: next[cause!].title, shifts } });
}

export function applyShift() {
  const { shift } = useUi.getState();
  setUi({ shift: null });
  if (!shift) return;
  const all = items().task;
  commit(shift.shifts.filter((s) => all[s.id]).map((s) => put('task', { ...all[s.id], when: s.to })), `Moved ${plural(shift.shifts.length, 'task')}`);
}

export function toggleTask(t: Task) {
  if (t.status === 'done') return void commit([put('task', { ...t, status: 'todo', doneAt: null })]);
  const saved = completeTask(t, todayNow(), systemNow(), newId());
  commit(saved.map((x) => put('task', x)), saved.length > 1 ? `Done. Next one: ${fmtDay((saved[0].when ?? saved[0].due)!, todayNow())}` : `Done: ${t.title}`);
}

export function setTaskStatus(t: Task, status: Task['status']) {
  if (status === t.status) return;
  if (status === 'done') toggleTask(t);
  else commit([put('task', { ...t, status, doneAt: null })]);
}

export function removeTask(t: Task) {
  const all = [t, ...descendants(t.id, items().task)];
  select(null);
  commit(all.map((x) => del('task', x.id)), all.length > 1 ? `Deleted "${t.title}" and ${plural(all.length - 1, 'sub-task')}` : `Deleted "${t.title}"`);
}

const nextColour = (): AreaColour => AREA_COLOURS[Object.keys(items().area).length % AREA_COLOURS.length];

export function addArea(name: string): Area {
  const a: Area = { id: newId(), name, colour: nextColour(), order: systemNow() };
  commit([put('area', a)]);
  return a;
}
export function addStarterAreas() {
  const names = ['Home', 'Work', 'Health', 'Money', 'Family and friends'];
  commit(names.map((name, i) => put('area', { id: newId(), name, colour: AREA_COLOURS[i], order: i })), 'Added five areas');
}
export function addProject(name: string, areaId: string | null): Project {
  const p: Project = { id: newId(), name, notes: '', areaId, status: 'active', start: null, due: null, order: systemNow() };
  commit([put('project', p)]);
  return p;
}
export const edit = {
  area: (a: Area, patch: Partial<Area>) => commit([put('area', { ...a, ...patch })]),
  project: (p: Project, patch: Partial<Project>) => commit([put('project', { ...p, ...patch })]),
  calendar: (c: Calendar, patch: Partial<Calendar>) => commit([put('calendar', { ...c, ...patch })]),
  event: (e: CalendarEvent, patch: Partial<CalendarEvent>) => commit([put('event', { ...e, ...patch })]),
};

export function removeArea(a: Area) {
  const { project, task, calendar } = items();
  const loose = <K extends 'project' | 'task' | 'calendar'>(kind: K, all: Record<string, { areaId: string | null }>): Change[] =>
    Object.values(all).filter((x) => x.areaId === a.id).map((x) => put(kind, { ...x, areaId: null } as never));
  select(null);
  if (useUi.getState().areaId === a.id) setUi({ areaId: null });
  commit([del('area', a.id), ...loose('project', project), ...loose('task', task), ...loose('calendar', calendar)], `Deleted the area "${a.name}". Its projects and tasks are kept`);
}

export function removeProject(p: Project) {
  const tasks = Object.values(items().task).filter((t) => t.projectId === p.id);
  const events = Object.values(items().event).filter((e) => e.projectId === p.id);
  const run = () => {
    select(null);
    if (useUi.getState().projectId === p.id) setUi({ projectId: null });
    commit([del('project', p.id), ...tasks.map((t) => del('task', t.id)), ...events.map((e) => put('event', { ...e, projectId: null }))], `Deleted "${p.name}"`);
  };
  if (!tasks.length) return run();
  setUi({ confirm: { title: `Delete "${p.name}"?`, body: `This also deletes its ${plural(tasks.length, 'task')}. Linked events are kept.`, action: 'Delete project', run } });
}

export function removeCalendar(c: Calendar) {
  const events = Object.values(items().event).filter((e) => e.calendarId === c.id);
  setUi({
    confirm: {
      title: `Delete "${c.name}"?`, body: `This removes the calendar and its ${plural(events.length, 'event')} from Plot. The original calendar is not touched.`, action: 'Delete calendar',
      run: () => commit([del('calendar', c.id), ...events.map((e) => del('event', e.id))], `Deleted "${c.name}"`),
    },
  });
}

export function addEvent(over: Pick<CalendarEvent, 'title' | 'start' | 'end' | 'allDay'> & Partial<CalendarEvent>, tz: string): CalendarEvent {
  const id = newId();
  const changes: Change[] = [];
  let home = Object.values(items().calendar).find((c) => c.source === 'manual');
  if (!home) {
    home = { id: newId(), name: 'My calendar', colour: 'blue', areaId: null, source: 'manual', lastImport: null, order: 0 };
    changes.push(put('calendar', home));
  }
  const e: CalendarEvent = {
    id, uid: `${id}@planner`, calendarId: home.id, notes: '', location: '', tz: over.allDay ? null : tz, rrule: null, exdates: [], rdates: [], overrides: [],
    projectId: null, missing: false, ...over,
  };
  commit([...changes, put('event', e)], `Added "${e.title}"`);
  return e;
}

export function removeEvent(e: CalendarEvent, at?: string) {
  select(null);
  if (at && e.rrule) commit([put('event', { ...e, exdates: [...e.exdates, at] })], `Skipped "${e.title}" on ${fmtDate(at.slice(0, 10))}`);
  else commit([del('event', e.id)], `Deleted "${e.title}"`);
}

export const tomorrow = () => addDays(todayNow(), 1);
