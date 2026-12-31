import { useMemo } from 'react';
import type { CalendarEvent, Items, Project, Task } from '../core/model/types.ts';
import { expandAll, type Occurrence } from '../core/calendar/expand.ts';
import { inInbox, taskPlace } from '../core/plan/today.ts';
import { VIEWER_TZ } from '../lib/format.ts';
import { useItems } from './planner.ts';
import { useUi } from './ui.ts';

export const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
export const sorted = <T extends { order: number }>(all: Record<string, T>) => Object.values(all).sort(byOrder);

export function eventPlace(e: CalendarEvent, items: Items) {
  const p = e.projectId ? items.project[e.projectId] : undefined;
  return { projectId: p?.id ?? null, areaId: p?.areaId ?? items.calendar[e.calendarId]?.areaId ?? null };
}
export const eventColour = (e: { calendarId: string }, items: Items) => items.calendar[e.calendarId]?.colour;
export function taskColour(t: Task, items: Items) {
  const { areaId } = taskPlace(t, items.project);
  return areaId ? items.area[areaId]?.colour : undefined;
}

/** Tasks, projects and events that match the area and project filter. */
export function useFiltered() {
  const items = useItems();
  const areaId = useUi((s) => s.areaId);
  const projectId = useUi((s) => s.projectId);
  return useMemo(() => {
    const fits = (place: { projectId: string | null; areaId: string | null }) => (!projectId || place.projectId === projectId) && (!areaId || place.areaId === areaId);
    return {
      items,
      tasks: sorted(items.task).filter((t) => fits(taskPlace(t, items.project))),
      projects: sorted(items.project).filter((p: Project) => fits({ projectId: p.id, areaId: p.areaId })),
      events: Object.values(items.event).filter((e) => fits(eventPlace(e, items))),
    };
  }, [items, areaId, projectId]);
}

export function useOccurrences(events: CalendarEvent[], from: string, to: string): Occurrence[] {
  return useMemo(() => expandAll(events, from, to, VIEWER_TZ), [events, from, to]);
}
export const useInboxCount = () => {
  const { task } = useItems();
  return useMemo(() => Object.values(task).filter(inInbox).length, [task]);
};
