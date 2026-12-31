import { addDays, addWallMinutes, instantToWall, wallToInstant } from '../dates/dates.ts';
import type { CalendarEvent, Task } from '../model/types.ts';
import { compact, OWN_UID } from './parse.ts';

const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

/** Lines may be at most 75 bytes, not characters. */
function fold(line: string): string {
  const parts: string[] = [];
  let part = '';
  let bytes = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0)!;
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes + size > 75) {
      parts.push(part);
      part = ' ';
      bytes = 1;
    }
    part += ch;
    bytes += size;
  }
  return [...parts, part].join('\r\n');
}

const time = (name: string, wall: string, tz: string | null) =>
  wall.length === 10 ? `${name};VALUE=DATE:${compact(wall)}` : tz === 'UTC' ? `${name}:${compact(wall)}Z` : tz ? `${name};TZID=${tz}:${compact(wall)}` : `${name}:${compact(wall)}`;

const offsetAt = (ms: number, tz: string) => Math.round((Date.parse(`${instantToWall(ms, tz)}:00Z`) - Math.floor(ms / 60_000) * 60_000) / 60_000);
const offsetText = (m: number) => `${m < 0 ? '-' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}${String(Math.abs(m) % 60).padStart(2, '0')}`;

/** The standard requires each named zone to be described. This lists its clock changes for the years in use. */
function zone(tz: string, from: number, to: number): string[] {
  const WEEK = 7 * 86_400_000;
  const block = (at: number, before: number, after: number) => {
    const kind = after > before ? 'DAYLIGHT' : 'STANDARD';
    return [`BEGIN:${kind}`, `DTSTART:${compact(new Date(at + before * 60_000).toISOString().slice(0, 16))}`, `TZOFFSETFROM:${offsetText(before)}`, `TZOFFSETTO:${offsetText(after)}`, `END:${kind}`];
  };
  let before = offsetAt(from, tz);
  const lines = ['BEGIN:VTIMEZONE', `TZID:${tz}`, ...block(from, before, before)];
  for (let t = from; t < to; t += WEEK) {
    const after = offsetAt(t + WEEK, tz);
    if (after === before) continue;
    let lo = t;
    let hi = t + WEEK;
    while (hi - lo > 60_000) {
      const mid = Math.floor((lo + hi) / 120_000) * 60_000;
      if (offsetAt(mid, tz) === before) lo = mid;
      else hi = mid;
    }
    lines.push(...block(hi, before, after));
    before = after;
  }
  return [...lines, 'END:VTIMEZONE'];
}

/**
 * Writes events, plus tasks that have a day. Tasks go out as events because Google Calendar and
 * Outlook ignore to-do entries.
 */
export function exportIcs(events: CalendarEvent[], tasks: Task[], now: number): string {
  const stamp = `DTSTAMP:${utc(now)}`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', "PRODID:-//Nicki's Planner//EN", 'CALSCALE:GREGORIAN'];

  const firstUse = new Map<string, number>();
  for (const e of events) {
    if (e.allDay || !e.tz || e.tz === 'UTC') continue;
    const year = Date.UTC(+e.start.slice(0, 4), 0, 1);
    firstUse.set(e.tz, Math.min(firstUse.get(e.tz) ?? year, year));
  }
  const horizon = Date.UTC(new Date(now).getUTCFullYear() + 5, 0, 1);
  for (const [tz, from] of firstUse) lines.push(...zone(tz, from, Math.max(horizon, from + 5 * 366 * 86_400_000)));

  for (const e of events) {
    const common = (title: string, location: string) => [`SUMMARY:${escape(title)}`, ...(location ? [`LOCATION:${escape(location)}`] : [])];
    const uid = `UID:${escape(e.uid)}`;
    lines.push('BEGIN:VEVENT', uid, stamp, time('DTSTART', e.start, e.tz), time('DTEND', e.end, e.tz), ...common(e.title, e.location));
    if (e.notes) lines.push(`DESCRIPTION:${escape(e.notes)}`);
    if (e.rrule) {
      lines.push(`RRULE:${e.rrule.replace(/UNTIL=(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{2}/, (whole, y, m, d, h, mi) => (e.tz ? `UNTIL=${utc(wallToInstant(`${y}-${m}-${d}T${h}:${mi}`, e.tz))}` : whole))}`);
    }
    for (const d of e.exdates) lines.push(time('EXDATE', d, e.tz));
    for (const d of e.rdates) lines.push(time('RDATE', d, e.tz));
    lines.push('END:VEVENT');
    for (const o of e.overrides) {
      lines.push('BEGIN:VEVENT', uid, stamp, time('RECURRENCE-ID', o.at, e.tz), time('DTSTART', o.start, e.tz), time('DTEND', o.end, e.tz), ...common(o.title, o.location));
      if (o.cancelled) lines.push('STATUS:CANCELLED');
      lines.push('END:VEVENT');
    }
  }

  for (const t of tasks) {
    const day = t.when ?? t.due;
    if (!day) continue;
    const start = t.at && t.when ? `${day}T${t.at}` : day;
    const end = start.length === 10 ? addDays(day, 1) : addWallMinutes(start, t.durationMin ?? 30);
    lines.push('BEGIN:VEVENT', `UID:task~${t.id}${OWN_UID}`, stamp, time('DTSTART', start, null), time('DTEND', end, null), `SUMMARY:${escape(t.title)}`);
    if (t.notes) lines.push(`DESCRIPTION:${escape(t.notes)}`);
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
