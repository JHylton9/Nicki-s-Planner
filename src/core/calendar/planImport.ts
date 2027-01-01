import { checkChange, put, type CalendarEvent, type Task } from '../model/types.ts';
import { inWords } from '../util/words.ts';
import type { ParsedEvent, ParsedTodo, Rejected } from './parse.ts';

const FIELDS = {
  title: ['title'],
  time: ['start', 'end', 'allDay', 'tz'],
  repeats: ['rrule', 'exdates', 'rdates', 'overrides'],
  location: ['location'],
  notes: ['notes'],
} as const satisfies Record<string, ReadonlyArray<keyof ParsedEvent>>;
export type ChangedField = keyof typeof FIELDS;

export interface ImportPlan {
  added: CalendarEvent[];
  changed: Array<{ before: CalendarEvent; after: CalendarEvent; fields: ChangedField[] }>;
  /** Saved events the file no longer has. They are flagged and kept. */
  missing: CalendarEvent[];
  unchanged: number;
  rejected: Rejected[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Compares a file with one calendar. Nothing is saved until the caller applies the plan. */
export function planImport(existing: CalendarEvent[], calendarId: string, parsed: ParsedEvent[]): ImportPlan {
  const plan: ImportPlan = { added: [], changed: [], missing: [], unchanged: 0, rejected: [] };
  const saved = new Map(existing.filter((e) => e.calendarId === calendarId).map((e) => [e.uid, e]));
  for (const p of parsed) {
    const before = saved.get(p.uid);
    saved.delete(p.uid);
    const after: CalendarEvent = { ...(before ?? { id: `${calendarId}~${p.uid}`, calendarId, projectId: null }), ...p, missing: false };
    const problem = checkChange(put('event', after));
    if (problem) {
      plan.rejected.push({ title: p.title.slice(0, 200), reason: inWords(problem) });
      continue;
    }
    if (!before) {
      plan.added.push(after);
      continue;
    }
    const fields = (Object.keys(FIELDS) as ChangedField[]).filter((f) => FIELDS[f].some((k) => !same(before[k], after[k])));
    if (fields.length || before.missing) plan.changed.push({ before, after, fields });
    else plan.unchanged++;
  }
  for (const e of saved.values()) {
    if (e.missing) plan.unchanged++;
    else plan.missing.push({ ...e, missing: true });
  }
  return plan;
}

/** To-dos already brought in are left as they are, since they may have been edited here. */
export function planTodos(existing: Record<string, Task>, todos: ParsedTodo[], areaId: string | null, now: number) {
  const added: Task[] = [];
  const rejected: Rejected[] = [];
  let already = 0;
  for (const [i, t] of todos.entries()) {
    const id = `todo~${t.uid}`;
    if (existing[id]) {
      already++;
      continue;
    }
    const created = new Date(now).toISOString();
    const task: Task = {
      id, title: t.title, notes: t.notes, projectId: null, areaId, parentId: null, status: t.done ? 'done' : 'todo', doneAt: t.done ? (t.doneAt ?? created) : null,
      someday: false, when: t.when, at: t.at, durationMin: null, due: t.due, blockedBy: [], eventIds: [], repeat: null, order: now + i, createdAt: created,
    };
    const problem = checkChange(put('task', task));
    if (problem) rejected.push({ title: t.title.slice(0, 200), reason: inWords(problem) });
    else added.push(task);
  }
  return { added, already, rejected };
}
