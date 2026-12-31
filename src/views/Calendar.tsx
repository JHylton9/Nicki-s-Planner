import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Dot, TaskCheck } from '../components/bits.tsx';
import { Button, IconButton, Segmented } from '../components/ui.tsx';
import type { Occurrence } from '../core/calendar/expand.ts';
import { addDays, addUnits, daysFrom, fromMinutes, monthGrid, startOfWeek, toMinutes } from '../core/dates/dates.ts';
import type { Items, Task } from '../core/model/types.ts';
import { layoutColumns } from '../core/plan/layout.ts';
import { colourVar, cx, FIRST_DAY, fmtDay, fmtHour, fmtMonth, fmtTime, fmtWeekday, isWeekend, plural } from '../lib/format.ts';
import { useNarrow } from '../lib/useNarrow.ts';
import { useWallNow } from '../lib/today.ts';
import { editTask } from '../state/actions.ts';
import { eventColour, taskColour, useFiltered, useOccurrences } from '../state/selectors.ts';
import { select, setUi } from '../state/ui.ts';

interface Day {
  day: string;
  events: Occurrence[];
  tasks: Task[];
}
const HOUR = 44;
const openEvent = (o: Occurrence) => select({ kind: 'event', id: o.eventId, at: o.key.slice(o.eventId.length + 1) });
const openTask = (t: Task) => select({ kind: 'task', id: t.id });
const drag = (t: Task) => ({ draggable: true, onDragStart: (e: DragEvent) => e.dataTransfer.setData('text/planner-task', t.id) });
const drop = (day: string, at?: (e: DragEvent) => string) => ({
  onDragOver: (e: DragEvent) => e.dataTransfer.types.includes('text/planner-task') && e.preventDefault(),
  onDrop: (e: DragEvent) => {
    const id = e.dataTransfer.getData('text/planner-task');
    if (!id) return;
    e.preventDefault();
    editTask(id, { when: day, ...(at ? { at: at(e) } : {}) }, 'Moved');
  },
});

export default function Calendar() {
  const now = useWallNow();
  const today = now.slice(0, 10);
  const narrow = useNarrow();
  const [params, setParams] = useSearchParams();
  const asked = params.get('day');
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const mode = params.get('show') === 'week' ? 'week' : 'month';
  const go = (d: string, m = mode) => setParams({ ...(d === today ? {} : { day: d }), ...(m === 'week' ? { show: 'week' } : {}) }, { replace: true });

  const { items, tasks, events } = useFiltered();
  const range = useMemo(() => (mode === 'month' ? monthGrid(day, FIRST_DAY) : daysFrom(startOfWeek(day, FIRST_DAY), 7)), [day, mode]);
  const occurrences = useOccurrences(events, range[0], range.at(-1)!);
  const days = useMemo<Day[]>(
    () => range.map((d) => ({ day: d, events: occurrences.filter((o) => o.day <= d && o.lastDay >= d), tasks: tasks.filter((t) => (t.when ?? t.due) === d && !t.someday).sort((a, b) => (a.at ?? '99').localeCompare(b.at ?? '99')) })),
    [range, occurrences, tasks],
  );
  const move = (n: number) => go(mode === 'month' ? addUnits(`${day.slice(0, 7)}-01`, n, 'month') : addDays(day, n * 7));

  return (
    <div className="flex h-full min-h-[34rem] flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="min-w-40 text-lg font-semibold">{fmtMonth(mode === 'week' ? range[3] : day)}</h1>
        <IconButton label={mode === 'month' ? 'Previous month' : 'Previous week'} onClick={() => move(-1)}><ChevronLeft /></IconButton>
        <IconButton label={mode === 'month' ? 'Next month' : 'Next week'} onClick={() => move(1)}><ChevronRight /></IconButton>
        <Button size="sm" onClick={() => go(today)}>Today</Button>
        <div className="flex-1" />
        <Segmented size="sm" label="Show" value={mode} onChange={(m) => go(day, m)} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
      </div>
      {mode === 'month' ? <Month days={days} day={day} today={today} items={items} narrow={narrow} onPick={go} /> : narrow ? <div className="flex flex-col gap-4">{days.map((d) => <Agenda key={d.day} d={d} today={today} items={items} />)}</div> : <Week days={days} now={now} items={items} />}
    </div>
  );
}

function EventChip({ o, d, items }: { o: Occurrence; d: string; items: Items }) {
  return (
    <button type="button" onClick={() => openEvent(o)} title={o.title} className="flex w-full items-center gap-1 truncate rounded-sm px-1 py-px text-left text-xs hover:brightness-110" style={{ background: `color-mix(in oklch, ${colourVar(eventColour(o, items))} 24%, transparent)`, borderLeft: `3px solid ${colourVar(eventColour(o, items))}` }}>
      {o.startTime && o.day === d && <span className="tabular shrink-0 opacity-75">{fmtTime(o.startTime)}</span>}
      <span className="truncate">{o.title}</span>
    </button>
  );
}
function TaskChip({ t, items }: { t: Task; items: Items }) {
  return (
    <button type="button" {...drag(t)} onClick={() => openTask(t)} title={t.title} className={cx('flex w-full cursor-grab items-center gap-1.5 truncate rounded-sm px-1 py-px text-left text-xs hover:bg-surface-secondary', t.status === 'done' && 'text-muted line-through')}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full border-[1.5px]" style={{ borderColor: colourVar(taskColour(t, items)), background: t.status === 'done' ? colourVar(taskColour(t, items)) : undefined }} />
      {t.at && <span className="tabular shrink-0 opacity-75">{fmtTime(t.at)}</span>}
      <span className="truncate">{t.title}</span>
      {!t.when && <span className="shrink-0 font-medium text-warning">due</span>}
    </button>
  );
}

function Month({ days, day, today, items, narrow, onPick }: { days: Day[]; day: string; today: string; items: Items; narrow: boolean; onPick: (d: string, show?: 'week') => void }) {
  const month = day.slice(0, 7);
  const MAX = 4;
  return (
    <>
      <div className={cx('flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-surface', !narrow && 'flex-1')}>
        <div className="grid grid-cols-7 border-b border-border">{days.slice(0, 7).map((d) => <div key={d.day} className="eyebrow px-2 py-1.5 max-sm:text-center">{fmtWeekday(d.day)}</div>)}</div>
        <div className="grid flex-1 auto-rows-fr grid-cols-7">
          {days.map((d, i) => {
            const all = [...d.events.map((o) => <EventChip key={o.key} o={o} d={d.day} items={items} />), ...d.tasks.map((t) => <TaskChip key={t.id} t={t} items={items} />)];
            const number = <span className={cx('tabular grid size-6 place-items-center rounded-full text-xs', d.day === today ? 'bg-accent font-semibold text-accent-foreground' : !d.day.startsWith(month) && 'text-muted opacity-70')}>{+d.day.slice(8)}</span>;
            const edge = cx('border-border', i % 7 > 0 && 'border-l', i > 6 && 'border-t', isWeekend(d.day) && 'bg-surface-secondary/50');
            const summary = `${fmtDay(d.day, today)}, ${plural(d.events.length, 'event')}, ${plural(d.tasks.length, 'task')}`;
            if (narrow) {
              return (
                <button key={d.day} type="button" aria-label={summary} aria-pressed={d.day === day} onClick={() => onPick(d.day)} className={cx('flex min-h-14 flex-col items-center gap-1 py-1', edge, d.day === day && 'ring-2 ring-highlight ring-inset')}>
                  {number}
                  <span className="flex gap-0.5">{[...d.events.map((o) => eventColour(o, items)), ...d.tasks.map((t) => taskColour(t, items))].slice(0, 4).map((c, n) => <Dot key={n} colour={c} className="size-1.5" />)}</span>
                </button>
              );
            }
            return (
              <div key={d.day} role="group" aria-label={summary} {...drop(d.day)} className={cx('group flex min-h-24 min-w-0 flex-col gap-0.5 overflow-hidden p-1', edge)}>
                <div className="flex items-center justify-between">
                  {number}
                  <button type="button" aria-label={`Add on ${fmtDay(d.day, today)}`} onClick={() => setUi({ adding: { when: d.day } })} className="grid size-6 place-items-center rounded text-muted opacity-0 group-hover:opacity-100 hover:bg-surface-secondary focus-visible:opacity-100"><Plus className="size-3.5" /></button>
                </div>
                {all.length > MAX ? all.slice(0, MAX - 1) : all}
                {all.length > MAX && <button type="button" className="px-1 text-left text-xs text-muted hover:underline" onClick={() => onPick(d.day, 'week')}>{all.length - MAX + 1} more</button>}
              </div>
            );
          })}
        </div>
      </div>
      {narrow && <Agenda d={days.find((d) => d.day === day) ?? { day, events: [], tasks: [] }} today={today} items={items} />}
    </>
  );
}

/** One day as a list, for small screens. */
function Agenda({ d, today, items }: { d: Day; today: string; items: Items }) {
  return (
    <section aria-label={fmtDay(d.day, today)} className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{fmtDay(d.day, today)}</h2>
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setUi({ adding: { when: d.day } })}>Add</Button>
      </div>
      {d.events.map((o) => (
        <button key={o.key} type="button" onClick={() => openEvent(o)} className="flex items-center gap-3 rounded-md bg-surface px-3 py-2.5 text-left shadow-surface">
          <Dot colour={eventColour(o, items)} />
          <span className="min-w-0 flex-1 break-words">{o.title}</span>
          <span className="tabular text-xs text-muted">{o.startTime ? fmtTime(o.startTime) : 'All day'}</span>
        </button>
      ))}
      {d.tasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 rounded-md bg-surface px-3 py-1.5 shadow-surface">
          <TaskCheck task={t} />
          <button type="button" onClick={() => openTask(t)} className={cx('min-w-0 flex-1 py-1 text-left break-words', t.status === 'done' && 'text-muted line-through')}>{t.title}</button>
          {t.at && <span className="tabular text-xs text-muted">{fmtTime(t.at)}</span>}
        </div>
      ))}
      {!d.events.length && !d.tasks.length && <p className="text-sm text-muted">Nothing planned.</p>}
    </section>
  );
}

function Week({ days, now, items }: { days: Day[]; now: string; items: Items }) {
  const today = now.slice(0, 10);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR;
  }, []);
  const [hover, setHover] = useState<string | null>(null);
  const columns = 'grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]';
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-surface">
      <div className={cx(columns, 'overflow-y-scroll border-b border-border')}>
        <div />
        {days.map((d) => (
          <div key={d.day} {...drop(d.day)} className="flex min-w-0 flex-col gap-0.5 border-l border-border p-1 pb-2">
            <div className="flex items-center gap-1.5 px-1 text-xs">
              <span className="text-muted">{fmtWeekday(d.day)}</span>
              <span className={cx('tabular grid size-6 place-items-center rounded-full', d.day === today && 'bg-accent font-semibold text-accent-foreground')}>{+d.day.slice(8)}</span>
            </div>
            <div className="flex max-h-28 flex-col gap-0.5 overflow-y-auto">
              {d.events.filter((o) => o.allDay || o.lastDay !== o.day).map((o) => <EventChip key={o.key} o={o} d={d.day} items={items} />)}
              {d.tasks.filter((t) => !t.at).map((t) => <TaskChip key={t.id} t={t} items={items} />)}
            </div>
          </div>
        ))}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-scroll">
        <div className={cx(columns, 'relative')} style={{ height: 24 * HOUR }}>
          <div>{Array.from({ length: 23 }, (_, h) => <div key={h} className="tabular absolute w-12 -translate-y-1/2 text-right text-[11px] whitespace-nowrap text-muted" style={{ top: (h + 1) * HOUR }}>{fmtHour(h + 1)}</div>)}</div>
          {days.map((d) => {
            const blocks = [
              ...d.events.filter((o) => !o.allDay && o.lastDay === o.day).map((o) => ({ key: o.key, title: o.title, start: toMinutes(o.startTime!), end: o.endTime === '00:00' ? 1440 : toMinutes(o.endTime!), colour: eventColour(o, items), open: () => openEvent(o), task: undefined as Task | undefined })),
              ...d.tasks.filter((t) => t.at).map((t) => ({ key: t.id, title: t.title, start: toMinutes(t.at!), end: Math.min(1440, toMinutes(t.at!) + (t.durationMin ?? 30)), colour: taskColour(t, items), open: () => openTask(t), task: t })),
            ].map((b) => ({ ...b, end: Math.max(b.end, b.start + 25) }));
            const places = layoutColumns(blocks);
            const minuteAt = (e: DragEvent) => fromMinutes(Math.max(0, Math.min(1425, Math.round(((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 4) * 15)));
            const target = drop(d.day, minuteAt);
            return (
              <div
                key={d.day} {...target}
                onDragEnter={() => setHover(d.day)} onDrop={(e) => { setHover(null); target.onDrop(e); }}
                className={cx('relative border-l border-border', isWeekend(d.day) && 'bg-surface-secondary/50', hover === d.day && 'bg-info/10')}
                style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, var(--border) ${HOUR - 1}px ${HOUR}px)` }}
              >
                {blocks.map((b, i) => (
                  <button
                    key={b.key} type="button" {...(b.task ? drag(b.task) : {})} onClick={b.open} title={b.title}
                    className={cx('absolute overflow-hidden rounded-md px-1.5 py-0.5 text-left text-xs leading-tight', b.task && 'border border-dashed', b.task?.status === 'done' && 'line-through opacity-60')}
                    style={{
                      top: (b.start / 60) * HOUR + 1, height: ((b.end - b.start) / 60) * HOUR - 2, left: `calc(${(places[i].col / places[i].cols) * 100}% + 1px)`, width: `calc(${100 / places[i].cols}% - 3px)`,
                      background: `color-mix(in oklch, ${colourVar(b.colour)} ${b.task ? 14 : 30}%, var(--surface))`, borderColor: colourVar(b.colour), ...(b.task ? {} : { borderLeft: `3px solid ${colourVar(b.colour)}` }),
                    }}
                  >
                    <span className="font-medium">{b.title}</span>
                    {b.end - b.start >= 45 && <span className="tabular block opacity-75">{fmtTime(fromMinutes(b.start))}</span>}
                  </button>
                ))}
                {d.day === today && <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-highlight" style={{ top: (toMinutes(now.slice(11)) / 60) * HOUR }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
