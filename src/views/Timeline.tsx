import { useEffect, useMemo, useRef, useState } from 'react';
import { Dot } from '../components/bits.tsx';
import { Filters } from '../components/Filters.tsx';
import { Button, EmptyState, Segmented } from '../components/ui.tsx';
import { addDays, addUnits, daysFrom, diffDays, startOfMonth, weekday } from '../core/dates/dates.ts';
import type { Project, Task } from '../core/model/types.ts';
import { isBlocked } from '../core/plan/tasks.ts';
import { isOverdue } from '../core/plan/today.ts';
import { colourVar, cx, FIRST_DAY, fmtDay, fmtMonth, fmtShortMonth, plural } from '../lib/format.ts';
import { useNarrow } from '../lib/useNarrow.ts';
import { useToday } from '../lib/today.ts';
import { taskColour, useFiltered } from '../state/selectors.ts';
import { select, setUi } from '../state/ui.ts';

const ZOOM = { weeks: 32, months: 11, year: 3.4 } as const;
type Zoom = keyof typeof ZOOM;
const ROW = 46;
const HEAD = 64;

interface Bar {
  id: string;
  kind: 'project' | 'task';
  title: string;
  from: string | null;
  to: string | null;
  colour: string | undefined;
  task?: Task;
}

export default function Timeline() {
  const { items, tasks, projects } = useFiltered();
  const today = useToday();
  const narrow = useNarrow();
  const [zoom, setZoom] = useState<Zoom>('weeks');
  const scroller = useRef<HTMLDivElement>(null);
  const px = ZOOM[zoom];
  const side = narrow ? 136 : 288;

  const { rows, undated } = useMemo(() => {
    const dated = tasks.filter((t) => !t.someday && (t.when || t.due));
    const bar = (t: Task): Bar => ({ id: t.id, kind: 'task', title: t.title, from: t.when ?? t.due, to: t.due && t.when && t.due > t.when ? t.due : (t.when ?? t.due), colour: taskColour(t, items), task: t });
    const byDate = (a: Task, b: Task) => (a.when ?? a.due)!.localeCompare((b.when ?? b.due)!);
    const out: Bar[] = [];
    const group = (title: string, id: string, p: Project | null, mine: Task[]) => {
      const bars = mine.sort(byDate).map(bar);
      const ends = bars.flatMap((b) => [b.from!, b.to!]).sort();
      out.push({ id, kind: 'project', title, from: p?.start ?? ends[0] ?? p?.due ?? null, to: p?.due ?? ends.at(-1) ?? p?.start ?? null, colour: p?.areaId ? items.area[p.areaId]?.colour : undefined });
      out.push(...bars);
    };
    for (const p of projects.filter((x) => x.status === 'active')) {
      const mine = dated.filter((t) => t.projectId === p.id);
      if (mine.length || p.start || p.due) group(p.name, p.id, p, mine);
    }
    const loose = dated.filter((t) => !t.projectId && t.status !== 'done');
    if (loose.length) group('No project', '', null, loose);
    return { rows: out, undated: tasks.filter((t) => t.status !== 'done' && !t.someday && !t.when && !t.due).length };
  }, [tasks, projects, items]);

  const { start, count } = useMemo(() => {
    const all = rows.flatMap((r) => [r.from, r.to]).filter((d) => d !== null).sort();
    const floor = addDays(today, -365);
    const ceiling = addDays(today, 1095);
    const first = [all[0] ?? today, addDays(today, -21)].sort()[0];
    const last = [all.at(-1) ?? today, addDays(today, zoom === 'year' ? 300 : 90)].sort()[1];
    const from = startOfMonth(first < floor ? floor : first);
    const to = addUnits(startOfMonth(last > ceiling ? ceiling : last), 1, 'month');
    return { start: from, count: diffDays(from, to) };
  }, [rows, today, zoom]);

  const x = (day: string) => Math.max(0, Math.min(count, diffDays(start, day))) * px;
  const toToday = () => scroller.current?.scrollTo({ left: x(today) - (narrow ? 32 : 160) });
  useEffect(toToday, [zoom, start]);

  const months = useMemo(() => {
    const out: string[] = [];
    for (let m = start; diffDays(start, m) < count; m = addUnits(m, 1, 'month')) out.push(m);
    return out;
  }, [start, count]);
  const ticks = useMemo(() => (zoom === 'year' ? [] : daysFrom(start, count).filter((d) => zoom === 'weeks' || weekday(d) === FIRST_DAY)), [start, count, zoom]);

  const at = new Map(rows.map((r, i) => [r.id, i]));
  const links = rows.flatMap((r, i) =>
    (r.task?.blockedBy ?? []).flatMap((id) => {
      const j = at.get(id);
      return j === undefined ? [] : [{ key: `${id}-${r.id}`, x1: x(rows[j].to!) + px, y1: j * ROW + ROW / 2, x2: x(r.from!), y2: i * ROW + ROW / 2, late: r.from! < rows[j].to! && rows[j].task?.status !== 'done' }];
    }),
  );

  if (!rows.length) {
    return <div className="page"><Filters /><EmptyState title="Nothing to show on the timeline yet" action={<Button onClick={() => setUi({ adding: { when: today } })}>Add a task with a date</Button>}>Tasks and projects appear here once they have a start or a deadline.</EmptyState></div>;
  }
  return (
    <div className="page h-full min-h-[34rem] pb-6!">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-2 sm:pt-4">
        <h1 className="headline">Timeline</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" label="Zoom" value={zoom} onChange={setZoom} options={[{ value: 'weeks', label: 'Weeks' }, { value: 'months', label: 'Months' }, { value: 'year', label: 'Year' }]} />
          <Button onClick={toToday}>Today</Button>
        </div>
      </div>
      <Filters />
      <div ref={scroller} tabIndex={0} role="region" aria-label="Timeline chart" className="relative min-h-0 flex-1 overflow-auto rounded-xl bg-surface">
        <div className="relative" style={{ width: side + count * px, minHeight: '100%' }}>
          <div className="sticky top-0 z-20 flex border-b border-border bg-surface" style={{ height: HEAD }}>
            <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-surface" style={{ width: side }} />
            <div className="relative flex-1">
              {months.map((m) => <div key={m} className="absolute top-2.5 border-l border-border font-medium" style={{ left: x(m), width: x(addUnits(m, 1, 'month')) - x(m) }}><span className="sticky inline-block max-w-full truncate px-2.5" style={{ left: side }}>{zoom === 'year' ? fmtShortMonth(m) : fmtMonth(m)}</span></div>)}
              {ticks.map((d) => <div key={d} className={cx('absolute bottom-2 text-center text-xs text-muted', d === today && 'font-medium text-foreground')} style={{ left: x(d), width: zoom === 'weeks' ? px : undefined }}>{+d.slice(8)}</div>)}
            </div>
          </div>
          <div className="relative">
            <svg aria-hidden className="pointer-events-none absolute z-[5]" style={{ left: side, top: 0 }} width={count * px} height={rows.length * ROW}>
              {links.map((l) => {
                const mid = Math.max(l.x1 + 6, l.x2 - 8);
                return (
                  <g key={l.key} fill="none" stroke={l.late ? 'var(--hot)' : 'var(--foreground)'} strokeWidth={1.5}>
                    <path d={l.x2 >= l.x1 + 12 ? `M${l.x1} ${l.y1}H${mid}V${l.y2}H${l.x2 - 2}` : `M${l.x1} ${l.y1}h6V${l.y2 - (l.y2 > l.y1 ? ROW / 2 : -ROW / 2)}H${l.x2 - 8}V${l.y2}h6`} strokeDasharray={l.late ? '4 3' : undefined} />
                    <path d={`M${l.x2 - 6} ${l.y2 - 3.5}l4 3.5l-4 3.5`} />
                  </g>
                );
              })}
            </svg>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 z-[4] border-l-2 border-hot" style={{ left: side + x(today) + px / 2 }} />
            {rows.map((r) => {
              const isProject = r.kind === 'project';
              const late = !!r.task && isOverdue(r.task, today);
              const blocked = !!r.task && isBlocked(r.task, items.task);
              const open = () => r.id && select({ kind: r.kind, id: r.id });
              const width = r.from && r.to ? Math.max(x(r.to) - x(r.from) + px, 6) : 0;
              const dates = r.from ? (r.from === r.to ? fmtDay(r.from, today) : `${fmtDay(r.from, today)} to ${fmtDay(r.to!, today)}`) : '';
              const state = [late && 'overdue', blocked && 'blocked', r.task?.status === 'done' && 'done'].filter(Boolean).join(', ');
              return (
                <div key={`${r.kind}${r.id}`} className={cx('flex', isProject && 'bg-tint')} style={{ height: ROW }}>
                  <button type="button" onClick={open} disabled={!r.id} className={cx('sticky left-0 z-10 flex shrink-0 items-center gap-2.5 border-r border-border px-5 text-left max-[899px]:px-3 max-[899px]:text-sm', isProject ? 'bg-surface-secondary font-medium' : 'bg-surface transition-colors hover:bg-surface-secondary')} style={{ width: side }}>
                    {isProject && <Dot colour={r.colour} />}
                    <span className={cx('truncate', r.task?.status === 'done' && 'text-muted line-through')}>{r.title}</span>
                  </button>
                  <div className="relative flex-1">
                    {r.from && (
                      <button
                        type="button" tabIndex={-1} onClick={open} title={`${r.title}: ${dates}${state && ` (${state})`}`} aria-label={`${r.title}: ${dates}${state && `, ${state}`}`}
                        className={cx('absolute top-1/2 -translate-y-1/2 rounded-sm', isProject ? 'h-2' : 'h-7', r.task?.status === 'done' && 'opacity-45', late && 'outline-2 outline-offset-1 outline-hot')}
                        style={{ left: x(r.from), width, background: blocked ? `repeating-linear-gradient(45deg, ${colourVar(r.colour)} 0 6px, transparent 6px 11px)` : colourVar(r.colour), border: blocked ? `1.5px solid ${colourVar(r.colour)}` : undefined }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span>Bars run from the start day to the deadline.</span><span>Striped: blocked.</span><span>Red outline: overdue.</span><span>Arrows: waits for.</span>{undated > 0 && <span>{plural(undated, 'open task')} without a date {undated === 1 ? 'is' : 'are'} not shown.</span>}
      </div>
    </div>
  );
}
