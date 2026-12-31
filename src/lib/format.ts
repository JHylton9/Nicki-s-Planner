import { diffDays, weekday } from '../core/dates/dates.ts';

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

const date = (day: string) => new Date(`${day}T00:00:00Z`);
const formatWith = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options });
  return (day: string) => f.format(date(day));
};
export const fmtLongWeekday = formatWith({ weekday: 'long' });
export const fmtLongDate = formatWith({ day: 'numeric', month: 'long', year: 'numeric' });
export const fmtLongMonth = formatWith({ month: 'long' });
export const fmtMonth = formatWith({ month: 'long', year: 'numeric' });
export const fmtShortMonth = formatWith({ month: 'short' });
export const fmtWeekday = formatWith({ weekday: 'short' });
export const fmtDate = formatWith({ day: 'numeric', month: 'short', year: 'numeric' });
const dayMonth = formatWith({ weekday: 'short', day: 'numeric', month: 'short' });

/** "Today", "Tomorrow", "Fri 8 Jan", or a full date when it is in another year. */
export function fmtDay(day: string, today: string): string {
  const n = diffDays(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return day.slice(0, 4) === today.slice(0, 4) || Math.abs(n) < 60 ? dayMonth(day) : fmtDate(day);
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
export const fmtTime = (hhmm: string) => clock.format(new Date(`2000-01-01T${hhmm}:00Z`));

const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' });
export const fmtHour = (h: number) => hour.format(new Date(Date.UTC(2000, 0, 1, h)));

export const fmtLength = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const isWeekend = (day: string) => [0, 6].includes(weekday(day));
export const colourVar = (colour: string | null | undefined) => `var(--layer-${colour ?? 'slate'})`;

type WeekLocale = Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
export const FIRST_DAY: 0 | 1 = (() => {
  const l = new Intl.Locale(navigator.language) as WeekLocale;
  return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay === 7 ? 0 : 1;
})();
export const VIEWER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
