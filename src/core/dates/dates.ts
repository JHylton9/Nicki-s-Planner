import type { Repeat } from '../model/types.ts';

/** Days are 'YYYY-MM-DD' strings; wall times are 'YYYY-MM-DDTHH:mm'. Both sort correctly as text. */
const DAY_MS = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const utc = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => fromUtc(utc(day) + n * DAY_MS);
export const diffDays = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);
/** 0 is Sunday. */
export const weekday = (day: string) => new Date(utc(day)).getUTCDay();
export const startOfWeek = (day: string, firstDay: 0 | 1) => addDays(day, -((weekday(day) - firstDay + 7) % 7));
export const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
export const daysFrom = (day: string, count: number) => Array.from({ length: count }, (_, i) => addDays(day, i));

/** The day for these parts, or null when it does not exist (31 February). */
export function makeDay(y: number, m: number, d: number): string | null {
  const s = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 && fromUtc(utc(s)) === s ? s : null;
}

export function addUnits(day: string, n: number, unit: Repeat['unit']): string {
  if (unit === 'day') return addDays(day, n);
  if (unit === 'week') return addDays(day, n * 7);
  const months = +day.slice(0, 4) * 12 + (+day.slice(5, 7) - 1) + (unit === 'year' ? n * 12 : n);
  const y = Math.floor(months / 12);
  const m = (months % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${pad(y, 4)}-${pad(m)}-${pad(Math.min(+day.slice(8, 10), last))}`;
}

export function monthGrid(day: string, firstDay: 0 | 1): string[] {
  const first = startOfMonth(day);
  const start = startOfWeek(first, firstDay);
  const next = addUnits(first, 1, 'month');
  return daysFrom(start, Math.ceil(diffDays(start, next) / 7) * 7);
}

export const toMinutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isZone(tz: string): boolean {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

const QUARTER = 900_000;
const offsets = new Map<string, Map<number, number>>();

/** Milliseconds ahead of UTC. Asking Intl is slow, and clocks only ever change on a quarter hour, so answers are kept. */
function offsetAt(ms: number, tz: string): number {
  let known = offsets.get(tz);
  if (!known) offsets.set(tz, (known = new Map()));
  const slot = Math.floor(ms / QUARTER);
  let offset = known.get(slot);
  if (offset === undefined) {
    const p: Record<string, number> = {};
    for (const { type, value } of formatter(tz).formatToParts(slot * QUARTER)) p[type] = +value;
    offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - slot * QUARTER;
    if (known.size > 50_000) known.clear();
    known.set(slot, offset);
  }
  return offset;
}

export const instantToWall = (ms: number, tz: string): string => new Date(ms + offsetAt(ms, tz)).toISOString().slice(0, 16);

const wallAsUtc = (wall: string) => Date.parse(`${wall.length === 10 ? `${wall}T00:00` : wall}:00Z`);

export function wallToInstant(wall: string, tz: string): number {
  const target = wallAsUtc(wall);
  // Two passes settle the offset on either side of a clock change.
  return target - offsetAt(target - offsetAt(target, tz), tz);
}

/** Adds minutes to a wall time, ignoring zones. */
export const addWallMinutes = (wall: string, minutes: number) => new Date(wallAsUtc(wall) + minutes * 60_000).toISOString().slice(0, 16);
export const wallMinutesBetween = (a: string, b: string) => (wallAsUtc(b) - wallAsUtc(a)) / 60_000;
