import { addDays, makeDay, weekday } from '../dates/dates.ts';

export interface QuickAdd {
  title: string;
  when: string | null;
  at: string | null;
  durationMin: number | null;
  due: string | null;
  projectId: string | null;
  areaId: string | null;
}
interface Context {
  today: string;
  projects: Array<{ id: string; name: string }>;
  areas: Array<{ id: string; name: string }>;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const WEEKDAY = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)';

type DateRule = [RegExp, (m: RegExpMatchArray, today: string) => string | null];

function dayAndMonth(d: string, month: string, today: string): string | null {
  const m = MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1;
  const year = +today.slice(0, 4);
  // 29 February needs up to eight years to come round again.
  for (let y = year; y <= year + 8; y++) {
    const day = makeDay(y, m, +d);
    if (day && day >= today) return day;
  }
  return null;
}

const DATE_RULES: DateRule[] = [
  [/(today|tonight)$/i, (_, t) => t],
  [/tomorrow$/i, (_, t) => addDays(t, 1)],
  [/in (\d{1,3}) (day|week)s?$/i, (m, t) => addDays(t, +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1))],
  [/next week$/i, (_, t) => addDays(t, 7)],
  [/(\d{4})-(\d{2})-(\d{2})$/, (m) => makeDay(+m[1], +m[2], +m[3])],
  [new RegExp(`${DAY} ${MONTH}$`, 'i'), (m, t) => dayAndMonth(m[1], m[2], t)],
  [new RegExp(`${MONTH} ${DAY}$`, 'i'), (m, t) => dayAndMonth(m[2], m[1], t)],
  [new RegExp(`${WEEKDAY}$`, 'i'), (m, t) => {
    const target = DAYS.findIndex((d) => d.startsWith(m[1].slice(0, 3).toLowerCase()));
    return addDays(t, (target - weekday(t) + 7) % 7 || 7);
  }],
];

const boundary = (text: string, index: number) => index === 0 || /\s/.test(text[index - 1]);

/**
 * Reads dates, times and lengths from the end of the text only, so "Watch the sun rise" stays a title.
 * `#project` and `@area` work anywhere.
 */
export function parseQuickAdd(input: string, { today, projects, areas }: Context): QuickAdd {
  const out: QuickAdd = { title: '', when: null, at: null, durationMin: null, due: null, projectId: null, areaId: null };
  let text = input.trim().replace(/\s+/g, ' ');

  const tag = (sign: string, from: Context['projects']) => {
    let id: string | null = null;
    text = text
      .replace(new RegExp(`(^|\\s)${sign}(\\S+)`, 'g'), (whole, _, name: string) => {
        const hit = id === null && from.find((x) => x.name.toLowerCase().replace(/\s+/g, '').startsWith(name.toLowerCase()));
        if (!hit) return whole;
        id = hit.id;
        return '';
      })
      .trim();
    return id;
  };
  out.projectId = tag('#', projects);
  out.areaId = tag('@', areas);

  const cut = (index: number) => text.slice(0, index).trimEnd();
  for (let found = true; found; ) {
    found = false;

    const time = text.match(/(?:\bat )?(\d{1,2})(?::([0-5]\d))? ?(am|pm)$/i) ?? text.match(/(?:\bat )?(\d{1,2}):([0-5]\d)$/);
    if (time && !out.at && time.index! > 0 && boundary(text, time.index!)) {
      let h = +time[1];
      const half = time[3]?.toLowerCase();
      const valid = half ? h >= 1 && h <= 12 : h <= 23;
      if (half) h = (h % 12) + (half === 'pm' ? 12 : 0);
      if (valid) {
        out.at = `${String(h).padStart(2, '0')}:${time[2] ?? '00'}`;
        text = cut(time.index!);
        found = true;
        continue;
      }
    }

    const length = text.match(/(?:\bfor )?(\d{1,3}(?:\.\d)?) ?(m|mins?|minutes?|h|hrs?|hours?)$/i);
    if (length && !out.durationMin && length.index! > 0 && boundary(text, length.index!)) {
      const minutes = Math.round(+length[1] * (length[2].toLowerCase().startsWith('h') ? 60 : 1));
      if (minutes >= 1 && minutes <= 1440) {
        out.durationMin = minutes;
        text = cut(length.index!);
        found = true;
        continue;
      }
    }

    for (const [rule, read] of DATE_RULES) {
      const m = text.match(rule);
      if (!m || !boundary(text, m.index!)) continue;
      const day = read(m, today);
      if (!day) continue;
      const before = cut(m.index!);
      const lead = before.match(/(^|\s)(due|by|on)$/i);
      const slot = lead && lead[2].toLowerCase() !== 'on' ? 'due' : 'when';
      const rest = lead ? before.slice(0, lead.index).trimEnd() : before;
      if (!rest || out[slot]) continue;
      out[slot] = day;
      text = rest;
      found = true;
      break;
    }
  }

  if (out.at && !out.when) out.when = today;
  out.title = text;
  return out;
}
