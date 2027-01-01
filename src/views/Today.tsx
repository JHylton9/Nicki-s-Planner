import { ArrowUpRight, CalendarPlus, Image, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Artwork, nameOf, useBackground } from '../components/Artwork.tsx';
import { Dot, TaskRow } from '../components/bits.tsx';
import { Filters } from '../components/Filters.tsx';
import { Button, Card, EmptyState, InfoTip } from '../components/ui.tsx';
import type { Occurrence } from '../core/calendar/expand.ts';
import { addDays, daysFrom } from '../core/dates/dates.ts';
import type { Task } from '../core/model/types.ts';
import { isBlocked } from '../core/plan/tasks.ts';
import { buildToday, isOverdue, nextUp } from '../core/plan/today.ts';
import { colourVar, cx, fmtDay, fmtLength, fmtLongDate, fmtLongWeekday, fmtTime, fmtWeekday, plural } from '../lib/format.ts';
import { useWallNow } from '../lib/today.ts';
import { addStarterAreas } from '../state/actions.ts';
import { eventColour, useFiltered, useOccurrences } from '../state/selectors.ts';
import { select, setUi } from '../state/ui.ts';

type Focus = 'all' | 'overdue' | 'today' | 'blocked';

export default function Today() {
  const now = useWallNow();
  const today = now.slice(0, 10);
  const { items, tasks, events } = useFiltered();
  const occurrences = useOccurrences(events, today, addDays(today, 6));
  const [focus, setFocus] = useState<Focus>('all');
  const plan = useMemo(() => buildToday(tasks, today), [tasks, today]);
  const blocked = useMemo(() => tasks.filter((t) => !t.someday && isBlocked(t, items.task)), [tasks, items.task]);
  const todays = occurrences.filter((o) => o.day <= today && o.lastDay >= today);
  const go = useNavigate();

  if (!Object.keys(items.task).length && !Object.keys(items.event).length && !Object.keys(items.project).length) return <Welcome hasAreas={!!Object.keys(items.area).length} onImport={() => void go('/data')} />;

  const toggle = (f: Focus) => setFocus(focus === f ? 'all' : f);
  const show = (f: Focus) => focus === 'all' || focus === f;
  const nothing = !plan.overdue.length && !plan.today.length;

  return (
    <div className="page">
      <Hero title={fmtLongWeekday(today)} subtitle={fmtLongDate(today)}>
        <UpNext next={nextUp(todays, tasks, now)} />
      </Hero>
      <Filters />
      <div className="grid grid-cols-2 gap-3 @3xl/main:grid-cols-4">
        <Stat label="Overdue" value={plan.overdue.length} fill="on-pigment bg-hot" active={focus === 'overdue'} onClick={() => toggle('overdue')} />
        <Stat label="To do today" value={plan.today.length} fill="bg-accent text-accent-foreground" active={focus === 'today'} onClick={() => toggle('today')} />
        <Stat label="Blocked" value={blocked.length} fill="on-pigment bg-(--layer-gold)" active={focus === 'blocked'} onClick={() => toggle('blocked')} />
        <div className="relative flex min-h-36 flex-col justify-between gap-3 rounded-xl bg-surface p-5 sm:min-h-40 sm:p-6">
          <div className="pr-8 font-medium">Planned work</div>
          <div>
            <div className={cx('font-medium tracking-[-0.04em]', plan.planned.minutes === null ? 'text-lg text-muted' : 'text-[clamp(1.75rem,1.3rem+1.6vw,2.75rem)] leading-none')}>{plan.planned.minutes === null ? (plan.planned.total ? 'No lengths set' : 'None') : fmtLength(plan.planned.minutes)}</div>
            <div className="mt-2 text-sm text-muted">{plan.planned.total ? `${plan.planned.withLength} of ${plural(plan.planned.total, 'task')} with a length` : 'Nothing planned today'}</div>
          </div>
          <div className="absolute top-3.5 right-3.5"><InfoTip label="About planned work" text="Adds up the length of today's tasks. Tasks without a length are not counted, so set one to make this useful." /></div>
        </div>
      </div>

      <div className="grid items-start gap-3 @4xl/main:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          {show('overdue') && plan.overdue.length > 0 && <TaskCard title="Overdue" tasks={plan.overdue} today={today} />}
          {show('today') && plan.today.length > 0 && <TaskCard title="To do today" tasks={plan.today} today={today} />}
          {focus === 'blocked' && blocked.length > 0 && <TaskCard title="Blocked" tasks={blocked} today={today} />}
          {((focus === 'all' && nothing) || (focus === 'overdue' && !plan.overdue.length) || (focus === 'today' && !plan.today.length) || (focus === 'blocked' && !blocked.length)) && (
            <Card>
              <EmptyState title={focus === 'overdue' ? 'Nothing is overdue' : focus === 'blocked' ? 'Nothing is blocked' : 'Nothing to do today'} action={focus === 'all' || focus === 'today' ? <Button icon={<Plus className="size-4" />} onClick={() => setUi({ adding: { when: today } })}>Add something for today</Button> : undefined} />
            </Card>
          )}
          {focus === 'all' && plan.upcoming.length > 0 && <TaskCard title="Coming up this week" tasks={plan.upcoming} today={today} />}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Card title="Schedule" actions={<Button size="sm" icon={<CalendarPlus className="size-[18px]" />} onClick={() => setUi({ adding: { when: today, event: true } })}>Event</Button>}>
            {todays.length ? <ul className="-mx-3 flex flex-col">{todays.map((o) => <ScheduleRow key={o.key} o={o} colour={eventColour(o, items)} past={!!o.endTime && `${o.lastDay}T${o.endTime}` < now} />)}</ul> : <p className="text-muted">No events today.</p>}
          </Card>
          <Week today={today} tasks={tasks} occurrences={occurrences} />
        </div>
      </div>
    </div>
  );
}

/** The picture that opens Today and the first-run screen. */
function Hero({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  const background = useBackground();
  return (
    <Artwork as="header" show={background} className="-mx-(--edge) -mt-(--bar) flex min-h-[22rem] flex-col justify-between gap-8 rounded-b-[2.25rem] px-(--edge) pt-[calc(var(--bar)+1rem)] pb-5 sm:pb-7 @3xl/main:min-h-[24rem] @3xl/main:flex-row @3xl/main:items-end">
      <div className="flex flex-1 flex-col justify-between gap-6 self-stretch">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-lg">{subtitle}</p>
          <Link to="/account" aria-label={`Change background (now ${nameOf(background)})`} className="-mr-3 inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors hover:bg-tint pointer-coarse:h-11 @3xl/main:mr-auto">
            <Image className="size-4" aria-hidden />{nameOf(background)}
          </Link>
        </div>
        <h1 className="display">{title}</h1>
      </div>
      {children}
    </Artwork>
  );
}

function UpNext({ next }: { next: ReturnType<typeof nextUp> }) {
  if (!next) {
    return (
      <div className="glass-ink w-full rounded-lg p-5 @3xl/main:w-80">
        <p className="text-sm text-muted">Up next</p>
        <p className="title mt-1.5">Nothing else with a time today</p>
      </div>
    );
  }
  return (
    <button type="button" onClick={() => select({ kind: next.kind, id: next.id, at: next.at })} className="glass-ink group flex w-full flex-col gap-8 rounded-lg p-5 text-left @3xl/main:w-80">
      <span className="flex w-full items-start justify-between gap-4">
        <span className="min-w-0">
          <span className="block text-sm text-muted">Up next</span>
          <span className="title mt-1.5 line-clamp-2 break-words">{next.title}</span>
        </span>
        <ArrowUpRight className="size-5 shrink-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
      </span>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[2rem] leading-none font-medium tracking-[-0.04em]">{fmtTime(next.time)}</span>
        <span className="text-sm text-muted">{next.inMinutes ? `in ${fmtLength(next.inMinutes)}` : 'now'}</span>
      </span>
    </button>
  );
}

/** Filled only when there is something to look at, so colour is worth noticing. */
function Stat({ label, value, fill, active, onClick }: { label: string; value: number; fill: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} title={active ? 'Show everything' : 'Show only these'} className={cx('flex min-h-36 flex-col justify-between gap-3 rounded-xl p-5 text-left transition hover:brightness-[0.97] active:scale-[0.99] sm:min-h-40 sm:p-6', value ? fill : 'bg-surface text-muted', active && 'outline-2 outline-offset-3 outline-(--ring) [--ring:currentColor]')}>
      <span className="font-medium">{label}</span>
      <span className="flex items-end justify-between gap-3">
        <span className="text-[clamp(3.5rem,2.6rem+3vw,5.5rem)] leading-[0.8] font-medium tracking-[-0.06em]">{value}</span>
        {active && <span className="text-right text-sm leading-tight">Showing only these</span>}
      </span>
    </button>
  );
}

const TaskCard = ({ title, tasks, today }: { title: string; tasks: Task[]; today: string }) => (
  <Card title={<>{title} <sup className="text-xs text-muted">{tasks.length}</sup></>} bodyClass="px-2! pb-3! sm:px-4! sm:pb-4!">
    <ul>{tasks.map((t) => <TaskRow key={t.id} task={t} today={today} />)}</ul>
  </Card>
);

function ScheduleRow({ o, colour, past }: { o: Occurrence; colour: string | undefined; past: boolean }) {
  return (
    <li>
      <button type="button" onClick={() => select({ kind: 'event', id: o.eventId, at: o.key.slice(o.eventId.length + 1) })} className={cx('flex w-full items-stretch gap-4 rounded-md py-2.5 pr-3 pl-3 text-left transition-colors hover:bg-tint', past && 'text-muted')}>
        <span className="tabular w-18 shrink-0 pt-px text-sm text-muted">{o.startTime ? fmtTime(o.startTime) : 'All day'}</span>
        <span aria-hidden className={cx('w-1.5 shrink-0 rounded-full', past && 'opacity-45')} style={{ background: colourVar(colour) }} />
        <span className="min-w-0">
          <span className="block font-medium break-words">{o.title}</span>
          {o.location && <span className="block truncate text-sm text-muted">{o.location}</span>}
        </span>
      </button>
    </li>
  );
}

/** How full each of the next seven days is. */
function Week({ today, tasks, occurrences }: { today: string; tasks: Task[]; occurrences: Occurrence[] }) {
  const days = daysFrom(today, 7).map((day) => ({
    day,
    events: occurrences.filter((o) => o.day <= day && o.lastDay >= day).length,
    tasks: tasks.filter((t) => t.status !== 'done' && !t.someday && !isOverdue(t, today) && (t.when === day || (t.due === day && t.when !== day))).length,
  }));
  const most = Math.max(1, ...days.map((d) => d.events + d.tasks));
  const go = useNavigate();
  return (
    <Card title="Next seven days" actions={<InfoTip label="About this chart" text="Counts events and open tasks on each day. A task counts on the day it starts and on its deadline." />}>
      <ol className="-mx-1 grid grid-cols-7 gap-1">
        {days.map((d) => (
          <li key={d.day}>
            <button type="button" onClick={() => void go(`/calendar?day=${d.day}`)} aria-label={`${fmtDay(d.day, today)}: ${plural(d.events, 'event')}, ${plural(d.tasks, 'task')}`} className="group flex w-full flex-col items-center gap-2 rounded-md py-1">
              <span className="text-sm font-medium">{d.events + d.tasks || <span className="text-muted">0</span>}</span>
              <span className="flex h-32 w-full max-w-11 flex-col justify-end gap-0.5 overflow-hidden rounded-sm bg-tint transition-colors group-hover:bg-tint-strong">
                {d.tasks > 0 && <span style={{ height: `${(d.tasks / most) * 100}%` }} className="rounded-sm bg-accent" />}
                {d.events > 0 && <span style={{ height: `${(d.events / most) * 100}%` }} className="rounded-sm bg-(--layer-blue)" />}
              </span>
              <span className={cx('text-sm', d.day === today ? 'font-medium' : 'text-muted')}>{fmtWeekday(d.day)}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex gap-5 text-sm text-muted">
        <span className="flex items-center gap-2"><Dot colour="blue" />Events</span>
        <span className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full bg-accent" />Tasks</span>
      </div>
    </Card>
  );
}

function Welcome({ hasAreas, onImport }: { hasAreas: boolean; onImport: () => void }): ReactNode {
  const steps = [
    { title: 'Write down the first thing', body: 'Type it the way you would say it: “Call movers tomorrow 3pm”.', action: <Button variant="primary" onClick={() => setUi({ adding: {} })}>Add a task</Button> },
    { title: 'Bring in your calendar', body: 'Import a file from Google, Outlook or Apple. You see every change before it is saved.', action: <Button onClick={onImport}>Import a calendar</Button> },
    { title: 'Set up your areas', body: 'Areas are the parts of life that never finish, such as home, work or health. Projects sit inside them.', action: hasAreas ? <span className="font-medium text-success">Areas are ready</span> : <Button onClick={addStarterAreas}>Add five to start</Button> },
  ];
  return (
    <div className="page">
      <Hero title="Start your planner" subtitle="Do these in any order." />
      <div className="grid gap-3 @4xl/main:grid-cols-3">
        {steps.map((s) => (
          <section key={s.title} className="flex flex-col items-start gap-3 rounded-xl bg-surface p-6 sm:p-7">
            <h2 className="title">{s.title}</h2>
            <p className="flex-1 pb-6 text-muted">{s.body}</p>
            {s.action}
          </section>
        ))}
      </div>
    </div>
  );
}
