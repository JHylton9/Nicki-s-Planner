import ICAL from 'ical.js';
import { addDays, addWallMinutes, diffDays, instantToWall, wallMinutesBetween, wallToInstant } from '../dates/dates.ts';
import type { CalendarEvent } from '../model/types.ts';

/** One appearance of an event, in the viewer's own time. */
export interface Occurrence {
  key: string;
  eventId: string;
  calendarId: string;
  title: string;
  location: string;
  allDay: boolean;
  day: string;
  /** The last day it touches. */
  lastDay: string;
  startTime: string | null;
  endTime: string | null;
  repeats: boolean;
}

/** Stops a hostile or broken rule from freezing the page. */
const MAX_STEPS = 20_000;

/** Every appearance that touches the days `from` to `to`, both included. */
export function expandEvent(e: CalendarEvent, from: string, to: string, viewerTz: string): Occurrence[] {
  const out: Occurrence[] = [];
  const minutes = e.allDay ? 0 : wallMinutesBetween(e.start, e.end);
  const nights = e.allDay ? diffDays(e.start, e.end) : 0;

  const show = (at: string, start: string, end: string, title: string, location: string) => {
    let s = start;
    let t = end;
    if (!e.allDay && e.tz && e.tz !== viewerTz) {
      s = instantToWall(wallToInstant(start, e.tz), viewerTz);
      t = instantToWall(wallToInstant(end, e.tz), viewerTz);
    }
    const day = s.slice(0, 10);
    const endsAtMidnight = e.allDay || (t.endsWith('T00:00') && t > s);
    const lastDay = endsAtMidnight ? addDays(t.slice(0, 10), -1) : t.slice(0, 10);
    if (lastDay < from || day > to) return;
    out.push({
      key: `${e.id}@${at}`, eventId: e.id, calendarId: e.calendarId, title, location, allDay: e.allDay, day, lastDay: lastDay < day ? day : lastDay,
      startTime: e.allDay ? null : s.slice(11), endTime: e.allDay ? null : t.slice(11), repeats: !!e.rrule || e.rdates.length > 0,
    });
  };
  const showAt = (at: string) => show(at, at, e.allDay ? addDays(at, nights) : addWallMinutes(at, minutes), e.title, e.location);

  const skip = new Set([...e.exdates, ...e.overrides.map((o) => o.at)]);
  // Some programs skip a timed event with a plain date.
  const skipped = (at: string) => skip.has(at) || skip.has(at.slice(0, 10));

  // Zones differ by up to 26 hours, so look a little wider than asked and let show() decide.
  const first = addDays(from, -2 - nights - Math.ceil(minutes / 1440));
  const last = addDays(to, 2);

  if (e.rrule) for (const at of steps(e, first, last)) if (!skipped(at)) showAt(at);
  if (!e.rrule && !skipped(e.start)) showAt(e.start);
  for (const at of e.rdates) if (!skipped(at) && at !== e.start) showAt(at);
  for (const o of e.overrides) if (!o.cancelled) show(o.at, o.start, o.end, o.title, o.location);
  return out.sort(byStart);
}

function* steps(e: CalendarEvent, first: string, last: string): Generator<string> {
  const rule = ICAL.Recur.fromString(e.rrule!);
  let start = e.start;
  // Without a count, a daily or weekly rule can begin close to the range instead of years back.
  const stride = rule.freq === 'DAILY' ? rule.interval : rule.freq === 'WEEKLY' ? rule.interval * 7 : 0;
  const gap = diffDays(start.slice(0, 10), first);
  if (stride && !rule.count && gap > stride) start = addDays(start.slice(0, 10), Math.floor(gap / stride) * stride) + start.slice(10);

  const seconds = e.allDay ? '' : ':00';
  const it = rule.iterator(e.allDay ? ICAL.Time.fromDateString(start) : ICAL.Time.fromDateTimeString(start + seconds));
  for (let i = 0; i < MAX_STEPS; i++) {
    const next = it.next();
    if (!next) return;
    const at = next.toString().slice(0, e.allDay ? 10 : 16);
    if (at.slice(0, 10) > last) return;
    if (at.slice(0, 10) >= first) yield at;
  }
}

/** All-day first, then by start time. */
export const byStart = (a: Occurrence, b: Occurrence) => compare(a.day, b.day) || compare(a.startTime ?? '', b.startTime ?? '') || a.title.localeCompare(b.title);
/** Dates and times sort correctly as plain text, which is far quicker than localeCompare. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const expandAll = (events: CalendarEvent[], from: string, to: string, tz: string) => events.flatMap((e) => expandEvent(e, from, to, tz)).sort(byStart);
