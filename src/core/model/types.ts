import { AREA_COLOURS } from '../../config/colours.ts';
import { byteSize } from '../util/same.ts';
import { bool, list, nullable, num, oneOf, shape, str, type Of } from './shape.ts';

/** The database takes at most 1 MB per record. */
const MAX_BYTES = 900_000;

/** Bump when a stored record's shape changes. */
export const SCHEMA_VERSION = 1;

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Wall-clock time without a zone, or a plain day for all-day events. */
const WALL = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?$/;
const ID = /^\S.*$/s;

const id = str(600, ID);
const day = str(10, DAY);
const wall = str(16, WALL);
const instant = str(30);
const order = num(-1e15, 1e15, false);

export const TASK_STATUSES = ['todo', 'doing', 'done'] as const;
export const PROJECT_STATUSES = ['active', 'someday', 'done'] as const;
export const REPEAT_UNITS = ['day', 'week', 'month', 'year'] as const;

export const SHAPES = {
  area: shape({ id, name: str(200), colour: oneOf(AREA_COLOURS), order }),
  project: shape({
    id, name: str(300), notes: str(50_000), areaId: nullable(id), status: oneOf(PROJECT_STATUSES),
    start: nullable(day), due: nullable(day), order,
  }),
  task: shape({
    id, title: str(1000), notes: str(50_000), projectId: nullable(id), areaId: nullable(id), parentId: nullable(id),
    status: oneOf(TASK_STATUSES), doneAt: nullable(instant), someday: bool,
    /** The day to start working on it. */
    when: nullable(day), at: nullable(str(5, TIME)), durationMin: nullable(num(1, 1440)),
    /** The deadline. Never moved automatically. */
    due: nullable(day),
    blockedBy: list(id, 100), eventIds: list(id, 100),
    /** `anchor` is the first date of the series, so the 31st stays the 31st after February. */
    repeat: nullable(shape({ every: num(1, 999), unit: oneOf(REPEAT_UNITS), anchor: day })),
    order, createdAt: instant,
  }),
  calendar: shape({
    id, name: str(300), colour: oneOf(AREA_COLOURS), areaId: nullable(id), source: oneOf(['manual', 'import']),
    lastImport: nullable(shape({ at: instant, file: str(300) })), order,
  }),
  event: shape({
    id, calendarId: id, uid: str(500), title: str(1000), notes: str(50_000), location: str(1000), allDay: bool,
    start: wall,
    /** Exclusive for all-day events, as in the iCalendar standard. */
    end: wall,
    /** IANA zone the wall times belong to; null means "wherever the viewer is". */
    tz: nullable(str(100)),
    rrule: nullable(str(1000)), exdates: list(wall, 5000), rdates: list(wall, 5000),
    /** Single changed or cancelled dates of a repeating event, keyed by their original start. */
    overrides: list(shape({ at: wall, start: wall, end: wall, title: str(1000), location: str(1000), cancelled: bool }), 2000),
    projectId: nullable(id),
    /** True when the last re-import of its calendar no longer contained it. */
    missing: bool,
  }),
} as const;

export type Kind = keyof typeof SHAPES;
export const KINDS = Object.keys(SHAPES) as Kind[];

export type Area = Of<typeof SHAPES.area>;
export type Project = Of<typeof SHAPES.project>;
export type Task = Of<typeof SHAPES.task>;
export type Calendar = Of<typeof SHAPES.calendar>;
export type CalendarEvent = Of<typeof SHAPES.event>;
export type Repeat = NonNullable<Task['repeat']>;

export interface Entities {
  area: Area;
  project: Project;
  task: Task;
  calendar: Calendar;
  event: CalendarEvent;
}
export type Entity = Entities[Kind];
export type Items = { [K in Kind]: Record<string, Entities[K]> };

export const emptyItems = (): Items => ({ area: {}, project: {}, task: {}, calendar: {}, event: {} });

/** A saved record, or `data: null` for a deletion. */
export type Change = { [K in Kind]: { kind: K; id: string; data: Entities[K] | null } }[Kind];

export const put = <K extends Kind>(kind: K, data: Entities[K]): Change => ({ kind, id: data.id, data }) as Change;
export const del = (kind: Kind, id: string): Change => ({ kind, id, data: null });

/** Returns the first problem with a change, or null when it is safe to store. */
export function checkChange(value: unknown): string | null {
  const c = value as { kind?: unknown; id?: unknown; data?: unknown } | null;
  if (typeof c !== 'object' || c === null) return 'change must be an object';
  if (typeof c.kind !== 'string' || !Object.hasOwn(SHAPES, c.kind)) return 'unknown kind';
  const problem = id(c.id, 'id');
  if (problem) return problem;
  if (c.data === null) return null;
  return SHAPES[c.kind as Kind](c.data, c.kind) ?? ((c.data as { id: string }).id !== c.id ? 'id does not match the record' : byteSize(c.data) > MAX_BYTES ? 'this item is too large' : null);
}
