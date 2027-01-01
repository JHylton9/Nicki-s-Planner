import ICAL from 'ical.js';
import { WINDOWS_ZONES } from '../../config/windowsZones.ts';
import { addDays, addWallMinutes, instantToWall, isZone, wallMinutesBetween, wallToInstant } from '../dates/dates.ts';
import type { CalendarEvent } from '../model/types.ts';
import { PlainError, plainly } from '../util/words.ts';

export type ParsedEvent = Omit<CalendarEvent, 'id' | 'calendarId' | 'projectId' | 'missing'>;
export interface ParsedTodo {
  uid: string;
  title: string;
  notes: string;
  when: string | null;
  at: string | null;
  due: string | null;
  done: boolean;
  doneAt: string | null;
}
export interface Rejected {
  title: string;
  reason: string;
}
export interface ParsedFile {
  name: string | null;
  events: ParsedEvent[];
  todos: ParsedTodo[];
  rejected: Rejected[];
  warnings: string[];
  /** Tasks this planner exported itself; bringing them back would double them. */
  own: number;
}

export const OWN_UID = '@nickis-planner';

/** A wall time with the zone it belongs to. `tz: null` is floating time. */
interface Moment {
  wall: string;
  tz: string | null;
  isDay: boolean;
}

const toZone = (m: Moment, tz: string | null) => (m.isDay || !m.tz || !tz || m.tz === tz ? m.wall : instantToWall(wallToInstant(m.wall, m.tz), tz));

export function parseIcs(input: string): ParsedFile {
  const source = input.replace(/^\uFEFF/, '');
  if (!/^\s*BEGIN:VCALENDAR/i.test(source)) throw new PlainError('This is not a calendar file (.ics).');
  let jcal: unknown[];
  try {
    jcal = ICAL.parse(source) as unknown[];
  } catch {
    throw new PlainError('This calendar file is damaged and could not be read.');
  }
  const roots = (Array.isArray(jcal[0]) ? jcal : [jcal]).map((j) => new ICAL.Component(j as unknown[]));

  const warnings = new Set<string>();
  const rejected: Rejected[] = [];

  const zoneOf = (tzid: string): string | null => {
    const id = WINDOWS_ZONES[tzid] ?? tzid;
    if (isZone(id)) return id;
    // Some programs add a prefix: "/example.org/20240101/America/New_York".
    const tail = tzid.match(/([A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)$/)?.[1];
    if (tail && isZone(tail)) return tail;
    warnings.add(`Plot does not know the time zone "${tzid}". Its events are shown at the time written in the file.`);
    return null;
  };
  const moment = (prop: ICAL.Property, value: unknown = prop.getFirstValue()): Moment => {
    const s = String(value);
    if (s.length === 10) return { wall: s, tz: null, isDay: true };
    const tzid = prop.getParameter('tzid');
    return { wall: s.slice(0, 16), tz: s.endsWith('Z') ? 'UTC' : tzid ? zoneOf(String(tzid)) : null, isDay: false };
  };
  const first = (c: ICAL.Component, name: string) => {
    const prop = c.getFirstProperty(name);
    return prop ? moment(prop) : null;
  };
  const text = (c: ICAL.Component, name: string) => {
    const v = c.getFirstPropertyValue(name);
    return v == null ? '' : String(v);
  };
  const moments = (c: ICAL.Component, name: string, tz: string | null) =>
    c.getAllProperties(name).flatMap((p) => p.getValues().map((v: unknown) => toZone(moment(p, v), tz)));
  const span = (c: ICAL.Component) => {
    const start = first(c, 'dtstart');
    if (!start) throw new PlainError('It has no start date.');
    const endAt = first(c, 'dtend');
    const length = c.getFirstPropertyValue('duration') as ICAL.Duration | null;
    let end = start.isDay ? addDays(start.wall, 1) : start.wall;
    if (endAt && endAt.isDay === start.isDay) end = toZone(endAt, start.tz);
    else if (length) {
      const minutes = Math.round(length.toSeconds() / 60);
      end = start.isDay ? addDays(start.wall, Math.max(1, Math.round(minutes / 1440))) : addWallMinutes(start.wall, minutes);
    }
    if (end < start.wall || (start.isDay && end === start.wall)) end = start.isDay ? addDays(start.wall, 1) : start.wall;
    return { start, end };
  };
  const collect = (c: ICAL.Component, read: () => void) => {
    let title = '';
    try {
      title = text(c, 'summary');
      read();
    } catch (e) {
      rejected.push({ title: title || '(No title)', reason: plainly(e, 'Something in it could not be understood.') });
    }
  };

  /** UNTIL is stored in the event's own wall time, which is what the expander steps through. */
  const rule = (c: ICAL.Component, tz: string | null, allDay: boolean) => {
    const rules = c.getAllProperties('rrule');
    if (!rules.length) return null;
    if (rules.length > 1) warnings.add('Some events repeat in more than one way. Only the first is used.');
    return String(rules[0].getFirstValue()).replace(/UNTIL=(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?/, (_, y, mo, d, h, mi, z) => {
      const day = `${y}-${mo}-${d}`;
      if (allDay) return `UNTIL=${y}${mo}${d}`;
      const wall = h === undefined ? `${day}T23:59` : z ? toZone({ wall: `${day}T${h}:${mi}`, tz: 'UTC', isDay: false }, tz) : `${day}T${h}:${mi}`;
      return `UNTIL=${compact(wall)}`;
    });
  };

  interface Master { event: ParsedEvent; revision: [number, string] }
  const masters = new Map<string, Master>();
  const changes: Array<{ uid: string; c: ICAL.Component; at: Moment; revision: [number, string] }> = [];
  const todos = new Map<string, ParsedTodo>();
  let own = 0;
  const newer = (a: [number, string], b: [number, string]) => a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);

  for (const root of roots) {
    for (const c of root.getAllSubcomponents('vevent')) {
      const uid = text(c, 'uid') || `no-uid:${text(c, 'dtstart')}:${text(c, 'summary')}`;
      if (uid.endsWith(OWN_UID)) {
        own++;
        continue;
      }
      collect(c, () => {
        const revision: [number, string] = [Number(text(c, 'sequence')) || 0, text(c, 'last-modified') || text(c, 'dtstamp')];
        const at = first(c, 'recurrence-id');
        if (at) {
          if (c.getFirstProperty('recurrence-id')!.getParameter('range')) warnings.add('A change to "this and all later" dates was applied to one date only.');
          changes.push({ uid, c, at, revision });
          return;
        }
        const { start, end } = span(c);
        if (text(c, 'status').toUpperCase() === 'CANCELLED') return;
        const known = masters.get(uid);
        if (known && !newer(revision, known.revision)) return;
        masters.set(uid, {
          revision,
          event: {
            uid, title: text(c, 'summary') || '(No title)', notes: text(c, 'description'), location: text(c, 'location'),
            allDay: start.isDay, start: start.wall, end, tz: start.tz, rrule: rule(c, start.tz, start.isDay),
            exdates: moments(c, 'exdate', start.tz), rdates: moments(c, 'rdate', start.tz).filter((d) => (d.length === 10) === start.isDay), overrides: [],
          },
        });
      });
    }

    for (const c of root.getAllSubcomponents('vtodo')) {
      collect(c, () => {
        const uid = text(c, 'uid') || `no-uid:${text(c, 'summary')}`;
        if (uid.endsWith(OWN_UID)) {
          own++;
          return;
        }
        const start = first(c, 'dtstart');
        const due = first(c, 'due');
        const doneAt = text(c, 'completed');
        todos.set(uid, {
          uid, title: text(c, 'summary') || '(No title)', notes: text(c, 'description'),
          when: start?.wall.slice(0, 10) ?? null, at: start && !start.isDay ? start.wall.slice(11) : null, due: due?.wall.slice(0, 10) ?? null,
          done: !!doneAt || text(c, 'status').toUpperCase() === 'COMPLETED', doneAt: doneAt ? new Date(doneAt).toISOString() : null,
        });
      });
    }
  }

  changes.sort((a, b) => (newer(a.revision, b.revision) ? 1 : -1));
  for (const { uid, c, at } of changes) {
    collect(c, () => {
      const cancelled = text(c, 'status').toUpperCase() === 'CANCELLED';
      const master = masters.get(uid)?.event;
      const { start, end } = span(c);
      if (!master) {
        // The file holds only the changed date, so it stands on its own.
        const own = `${uid}#${at.wall}`;
        if (!cancelled)
          masters.set(own, { revision: [0, ''], event: { uid: own, title: text(c, 'summary') || '(No title)', notes: text(c, 'description'), location: text(c, 'location'), allDay: start.isDay, start: start.wall, end, tz: start.tz, rrule: null, exdates: [], rdates: [], overrides: [] } });
        return;
      }
      const key = toZone(at, master.tz);
      const local = toZone(start, master.tz);
      const change = {
        at: key, start: local, end: start.isDay ? end : addWallMinutes(local, wallMinutesBetween(start.wall, end)),
        title: text(c, 'summary') || master.title, location: text(c, 'location'), cancelled,
      };
      master.overrides = [...master.overrides.filter((o) => o.at !== key), change];
    });
  }

  const name = roots.map((r) => text(r, 'x-wr-calname')).find(Boolean) ?? null;
  return { name, events: [...masters.values()].map((m) => m.event), todos: [...todos.values()], rejected, warnings: [...warnings], own };
}

/** '2027-01-04T09:00' → '20270104T090000' */
export const compact = (wall: string) => (wall.length === 10 ? wall.replaceAll('-', '') : `${wall.replace(/[-:]/g, '')}00`);
