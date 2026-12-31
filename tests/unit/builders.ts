import type { CalendarEvent, Project, Task } from '../../src/core/model/types.ts';

export const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Task', notes: '', projectId: null, areaId: null, parentId: null, status: 'todo', doneAt: null,
  someday: false, when: null, at: null, durationMin: null, due: null, blockedBy: [], eventIds: [], repeat: null,
  order: 0, createdAt: '2027-01-01T00:00:00.000Z', ...over,
});

export const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', name: 'Project', notes: '', areaId: null, status: 'active', start: null, due: null, order: 0, ...over,
});

export const event = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1', calendarId: 'c1', uid: 'u1', title: 'Event', notes: '', location: '', allDay: false,
  start: '2027-01-04T09:00', end: '2027-01-04T10:00', tz: 'America/Jamaica', rrule: null, exdates: [], rdates: [],
  overrides: [], projectId: null, missing: false, ...over,
});
