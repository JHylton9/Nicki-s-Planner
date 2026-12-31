import { addDays, addUnits, diffDays } from '../dates/dates.ts';
import type { Task } from '../model/types.ts';

export type TaskIndex = Record<string, Task>;

export const isBlocked = (t: Task, all: TaskIndex) => t.status !== 'done' && t.blockedBy.some((id) => all[id] && all[id].status !== 'done');

/** True when making `blockerId` block `taskId` would create a loop. */
export function wouldCycle(taskId: string, blockerId: string, all: TaskIndex): boolean {
  const seen = new Set<string>();
  const stack = [blockerId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(all[id]?.blockedBy ?? []));
  }
  return false;
}

/** The last day a task needs: its deadline, or the day it is planned for. */
export const finishOf = (t: Task) => (t.due && t.when ? (t.due > t.when ? t.due : t.when) : (t.due ?? t.when));

export interface Shift {
  id: string;
  from: string;
  to: string;
  /** The new start is after the task's own deadline, which is never moved. */
  passesDue: boolean;
}

/** Which dependent tasks would now start before their blocker finishes, and where they would move. */
export function proposeShift(movedId: string, all: TaskIndex): Shift[] {
  const starts = new Map<string, string>();
  const finish = (t: Task) => finishOf(starts.has(t.id) ? { ...t, when: starts.get(t.id)! } : t);
  const queue = [movedId];
  // Links cannot form a loop, but stored data is not trusted to stay that way.
  for (let steps = 0; queue.length && steps < 10_000; steps++) {
    const blocker = all[queue.shift()!];
    const end = blocker && blocker.status !== 'done' ? finish(blocker) : null;
    if (!end) continue;
    for (const t of Object.values(all)) {
      if (t.id === movedId || t.status === 'done' || !t.when || !t.blockedBy.includes(blocker.id)) continue;
      if ((starts.get(t.id) ?? t.when) < end) {
        starts.set(t.id, end);
        queue.push(t.id);
      }
    }
  }
  return [...starts].map(([id, to]) => ({ id, from: all[id].when!, to, passesDue: !!all[id].due && to > all[id].due! }));
}

/** Records to save when a task is finished. The first is always the task itself. */
export function completeTask(t: Task, today: string, now: number, copyId: string): Task[] {
  const done: Task = { ...t, status: 'done', doneAt: new Date(now).toISOString() };
  const base = t.when ?? t.due;
  if (!t.repeat || !base) return [done];

  const { every, unit, anchor } = t.repeat;
  const after = base > today ? base : today;
  let n = 1;
  let next = addUnits(anchor, every, unit);
  while (next <= after) next = addUnits(anchor, every * ++n, unit);
  return [
    { ...t, status: 'todo', doneAt: null, when: t.when && next, due: t.due && (t.when ? addDays(next, diffDays(t.when, t.due)) : next) },
    { ...done, id: copyId, repeat: null },
  ];
}

export function descendants(id: string, all: TaskIndex): Task[] {
  const out: Task[] = [];
  const seen = new Set([id]);
  const visit = (parent: string) => {
    for (const t of Object.values(all)) {
      if (t.parentId !== parent || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(t);
      visit(t.id);
    }
  };
  visit(id);
  return out;
}
