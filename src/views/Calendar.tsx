import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Dot, TaskCheck } from '../components/bits.tsx';
import { Filters } from '../components/Filters.tsx';
import { Button, IconButton, Segmented } from '../components/ui.tsx';
import type { Occurrence } from '../core/calendar/expand.ts';
import { addDays, addUnits, daysFrom, fromMinutes, monthGrid, startOfWeek, toMinutes } from '../core/dates/dates.ts';
import type { Items, Task } from '../core/model/types.ts';
import { layoutColumns } from '../core/plan/layout.ts';
import { colourVar, cx, FIRST_DAY, fmtDay, fmtHour, fmtLongMonth, fmtTime, fmtWeekday, isWeekend, plural } from '../lib/format.ts';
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
const HOUR = 56;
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
  const shown = mode === 'week' ? range[3] : day;
  const move = (n: number) => go(mode === 'month' ? addUnits(`${day.slice(0, 7)}-01`, n, 'month') : addDays(day, n * 7));

  return (
    <div className="page h-full min-h-[46rem] pb-6! max-[899px]:h-auto">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-2 sm:pt-4">
        <h1 className="headline">{fmtLongMonth(shown)} <span className="text-muted">{shown.slice(0, 4)}</span></h1>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" label="Show" value={mode} onChange={(m) => go(day, m)} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
          <Button className="max-sm:px-3.5" onClick={() => go(today)}>Today</Button>
          <IconButton className="size-11 bg-tint" label={mode === 'month' ? 'Previous month' : 'Previous week'} onClick={() => move(-1)}><ChevronLeft /></IconButton>
          <IconButton className="size-11 bg-tint" label={mode === 'month' ? 'Next month' : 'Next week'} onClick={() => move(1)}><ChevronRight /></IconButton>
        </div>
      </div>
      <Filters />
      {mode === 'month' ? <Month days={days} day={day} today={today} items={items} narrow={narrow} onPick={go} /> : narrow ? <div className="flex flex-col gap-6">{days.map((d) => <Agenda key={d.day} d={d} today={today} items={items} />)}</div> : <Week days={days} now={now} items={items} />}
    </div>
  );
}

function EventChip({ o, d, items }: { o: Occurrence; d: string; items: Items }) {
  return (
    <button type="button" onClick={() => openEvent(o)} title={o.title} className="on-pigment flex w-full shrink-0 items-center gap-1.5 truncate rounded-sm px-2 py-0.5 text-left text-xs transition hover:brightness-95" style={{ background: colourVar(eventColour(o, items)) }}>
      {o.startTime && o.day === d && <span className="shrink-0 opacity-75">{fmtTime(o.startTime)}</span>}
      <span className="truncate font-medium">{o.title}</span>
    </button>
  );
}
function TaskChip({ t, items }: { t: Task; items: Items }) {
  return (
    <button type="button" {...drag(t)} onClick={() => openTask(t)} title={t.title} className={cx('flex w-full shrink-0 cursor-grab items-center gap-1.5 truncate rounded-sm bg-tint px-2 py-0.5 text-left text-xs transition-colors hover:bg-tint-strong', t.status === 'done' && 'text-muted line-through')}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: colourVar(taskColour(t, items)) }} />
      {t.at && <span className="shrink-0 opacity-75">{fmtTime(t.at)}</span>}
      <span className="truncate">{t.title}</span>
      {!t.when && <span className="shrink-0 font-medium text-warning">due</span>}
    </button>
  );
}

function Month({ days, day, today, items, narrow, onPick }: { days: Day[]; day: string; today: string; items: Items; narrow: boolean; onPick: (d: string, show?: 'week') => void }) {
  const month = day.slice(0, 7);
  const MAX = 3;
  return (
    <>
      <div className={cx('flex min-h-0 flex-col gap-1.5', !narrow && 'flex-1')}>
        <div className="grid grid-cols-7 gap-1.5">{days.slice(0, 7).map((d) => <div key={d.day} className="px-3 py-1 text-sm text-muted max-[899px]:px-0 max-[899px]:text-center">{fmtWeekday(d.day)}</div>)}</div>
        <div className="grid flex-1 auto-rows-[minmax(7.25rem,1fr)] grid-cols-7 gap-1.5 max-[899px]:auto-rows-fr max-[899px]:gap-1">
          {days.map((d) => {
            const all = [...d.events.map((o) => <EventChip key={o.key} o={o} d={d.day} items={items} />), ...d.tasks.map((t) => <TaskChip key={t.id} t={t} items={items} />)];
            const number = <span className={cx('grid size-7 place-items-center rounded-full font-medium', d.day === today ? 'bg-accent text-accent-foreground' : !d.day.startsWith(month) && 'text-muted')}>{+d.day.slice(8)}</span>;
            const tile = cx('rounded-lg max-[899px]:rounded-md', !d.day.startsWith(month) ? 'bg-tint' : isWeekend(d.day) ? 'bg-surface-secondary' : 'bg-surface');
            const summary = `${fmtDay(d.day, today)}, ${plural(d.events.length, 'event')}, ${plural(d.tasks.length, 'task')}`;
            if (narrow) {
              return (
                <button key={d.day} type="button" aria-label={summary} aria-pressed={d.day === day} onClick={() => onPick(d.day)} className={cx('flex min-h-14 flex-col items-center gap-1 py-1.5', tile, d.day === day && 'ring-2 ring-accent ring-inset')}>
                  {number}
                  <span className="flex gap-0.5">{[...d.events.map((o) => eventColour(o, items)), ...d.tasks.map((t) => taskColour(t, items))].slice(0, 3).map((c, n) => <Dot key={n} colour={c} className="size-1.5" />)}</span>
                </button>
              );
            }
            return (
              <div key={d.day} role="group" aria-label={summary} {...drop(d.day)} className={cx('group flex min-h-0 min-w-0 flex-col gap-[3px] overflow-hidden p-1.5', tile)}>
                <div className="flex items-center justify-between">
                  {number}
                  <button type="button" aria-label={`Add on ${fmtDay(d.day, today)}`} onClick={() => setUi({ adding: { when: d.day } })} className="grid size-7 place-items-center rounded-full opacity-0 transition group-hover:opacity-100 hover:bg-tint-strong focus-visible:opacity-100"><Plus className="size-4" /></button>
                </div>
                {all.length > MAX ? all.slice(0, MAX - 1) : all}
                {all.length > MAX && <button type="button" className="px-2 text-left text-xs text-muted hover:underline" onClick={() => onPick(d.day, 'week')}>{all.length - MAX + 1} more</button>}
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
    <section aria-label={fmtDay(d.day, today)} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <h2 className="title">{fmtDay(d.day, today)}</h2>
        <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setUi({ adding: { when: d.day } })}>Add</Button>
      </div>
      {d.events.map((o) => (
        <button key={o.key} type="button" onClick={() => openEvent(o)} className="flex min-h-14 items-center gap-3.5 rounded-lg bg-surface px-4 py-2 text-left">
          <span aria-hidden className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: colourVar(eventColour(o, items)) }} />
          <span className="min-w-0 flex-1 font-medium break-words">{o.title}</span>
          <span className="text-sm text-muted">{o.startTime ? fmtTime(o.startTime) : 'All day'}</span>
        </button>
      ))}
      {d.tasks.map((t) => (
        <div key={t.id} className="flex min-h-14 items-center gap-3.5 rounded-lg bg-surface px-4 py-2">
          <TaskCheck task={t} />
          <button type="button" onClick={() => openTask(t)} className={cx('min-w-0 flex-1 py-1 text-left font-medium break-words pointer-coarse:min-h-11', t.status === 'done' && 'text-muted line-through')}>{t.title}</button>
          {t.at && <span className="text-sm text-muted">{fmtTime(t.at)}</span>}
        </div>
      ))}
      {!d.events.length && !d.tasks.length && <p className="text-muted">Nothing planned.</p>}
    </section>
  );
}

function Week({ days, now, items }: { days: Day[]; now: string; items: Items }) {
  const today = now.slice(0, 10);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR - 14;
  }, []);
  const [hover, setHover] = useState<string | null>(null);
  const columns = 'grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]';
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-surface">
      <div className={cx(columns, 'overflow-y-scroll border-b border-border')}>
        <div />
        {days.map((d) => (
          <div key={d.day} {...drop(d.day)} className="flex min-w-0 flex-col gap-2 border-l border-border p-2 pb-3">
            <div className="flex items-center justify-between pt-1 pl-1 text-sm">
              <span className="text-muted">{fmtWeekday(d.day)}</span>
              <span className={cx('grid size-9 place-items-center rounded-full text-lg font-medium', d.day === today && 'bg-accent text-accent-foreground')}>{+d.day.slice(8)}</span>
            </div>
            <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
              {d.events.filter((o) => o.allDay || o.lastDay !== o.day).map((o) => <EventChip key={o.key} o={o} d={d.day} items={items} />)}
              {d.tasks.filter((t) => !t.at).map((t) => <TaskChip key={t.id} t={t} items={items} />)}
            </div>
          </div>
        ))}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-scroll">
        <div className={cx(columns, 'relative')} style={{ height: 24 * HOUR }}>
          <div>{Array.from({ length: 23 }, (_, h) => <div key={h} className="absolute w-15 -translate-y-1/2 text-right text-xs whitespace-nowrap text-muted" style={{ top: (h + 1) * HOUR }}>{fmtHour(h + 1)}</div>)}</div>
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
                className={cx('relative border-l border-border', isWeekend(d.day) && 'bg-tint', hover === d.day && 'bg-tint-strong')}
                style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, var(--border) ${HOUR - 1}px ${HOUR}px)` }}
              >
                {blocks.map((b, i) => (
                  <button
                    key={b.key} type="button" {...(b.task ? drag(b.task) : {})} onClick={b.open} title={b.title}
                    className={cx('absolute overflow-hidden rounded-sm px-2 py-1.5 text-left text-xs leading-tight transition hover:brightness-95', b.task ? 'border-[1.5px] border-dashed' : 'on-pigment', b.task?.status === 'done' && 'line-through opacity-60')}
                    style={{
                      top: (b.start / 60) * HOUR + 1, height: ((b.end - b.start) / 60) * HOUR - 2, left: `calc(${(places[i].col / places[i].cols) * 100}% + 1px)`, width: `calc(${100 / places[i].cols}% - 3px)`,
                      background: b.task ? `color-mix(in oklab, ${colourVar(b.colour)} 26%, var(--surface))` : colourVar(b.colour), borderColor: `color-mix(in oklab, ${colourVar(b.colour)}, var(--foreground) 25%)`,
                    }}
                  >
                    <span className="font-medium">{b.title}</span>
                    {b.end - b.start >= 45 && <span className="block opacity-75">{fmtTime(fromMinutes(b.start))}</span>}
                  </button>
                ))}
                {d.day === today && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-hot before:absolute before:-top-[5px] before:-left-1 before:size-2 before:rounded-full before:bg-hot" style={{ top: (toMinutes(now.slice(11)) / 60) * HOUR }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
