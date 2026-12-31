import type { Occurrence } from '../calendar/expand.ts';
import { addDays, toMinutes } from '../dates/dates.ts';
import type { Project, Task } from '../model/types.ts';

const open = (t: Task) => t.status !== 'done' && !t.someday;
const byTime = (a: Task, b: Task) => (a.at ?? '99').localeCompare(b.at ?? '99') || a.order - b.order;

export const inInbox = (t: Task) => open(t) && !t.projectId && !t.areaId && !t.parentId && !t.when && !t.due;

/** Overdue means a missed deadline, or a planned day that passed with no deadline still ahead. */
export const isOverdue = (t: Task, today: string) => open(t) && (t.due ? t.due < today : !!t.when && t.when < today);
export const isForToday = (t: Task, today: string) => open(t) && !isOverdue(t, today) && ((!!t.when && t.when <= today) || t.due === today);

export function buildToday(tasks: Task[], today: string) {
  const horizon = addDays(today, 7);
  const overdue = tasks.filter((t) => isOverdue(t, today)).sort((a, b) => (a.due ?? a.when!).localeCompare(b.due ?? b.when!));
  const now = tasks.filter((t) => isForToday(t, today)).sort(byTime);
  const next = (t: Task) => (t.when && t.when > today ? t.when : t.due);
  const upcoming = tasks
    .filter((t) => open(t) && !isOverdue(t, today) && !isForToday(t, today) && !!next(t) && next(t)! <= horizon)
    .sort((a, b) => next(a)!.localeCompare(next(b)!) || byTime(a, b));
  const lengths = now.flatMap((t) => t.durationMin ?? []);
  return {
    overdue,
    today: now,
    upcoming,
    planned: { minutes: lengths.length ? lengths.reduce((a, b) => a + b, 0) : null, withLength: lengths.length, total: now.length },
  };
}

/** Where a task lives. A project's area wins over the task's own. */
export function taskPlace(t: Task, projects: Record<string, Project>): { projectId: string | null; areaId: string | null } {
  const p = t.projectId ? projects[t.projectId] : undefined;
  return { projectId: p?.id ?? null, areaId: p ? p.areaId : t.areaId };
}

/** The soonest thing with a time that is still to come today. */
export function nextUp(occurrences: Array<Pick<Occurrence, 'key' | 'eventId' | 'title' | 'day' | 'startTime'>>, tasks: Task[], now: string) {
  const today = now.slice(0, 10);
  const time = now.slice(11);
  const [first] = [
    ...occurrences.filter((o) => o.day === today).map((o) => ({ kind: 'event' as const, id: o.eventId, at: o.key.slice(o.eventId.length + 1) as string | undefined, title: o.title, time: o.startTime })),
    ...tasks.filter((t) => open(t) && t.when === today).map((t) => ({ kind: 'task' as const, id: t.id, at: undefined, title: t.title, time: t.at })),
  ]
    .flatMap((x) => (x.time && x.time >= time ? [{ ...x, time: x.time, inMinutes: toMinutes(x.time) - toMinutes(time) }] : []))
    .sort((a, b) => a.inMinutes - b.inMinutes);
  return first ?? null;
}
