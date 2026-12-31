import { CalendarPlus, Plus, Sparkles } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Dot, TaskRow } from '../components/bits.tsx';
import { Button, Card, EmptyState, InfoTip, PageHeader } from '../components/ui.tsx';
import type { Occurrence } from '../core/calendar/expand.ts';
import { addDays, daysFrom } from '../core/dates/dates.ts';
import type { Task } from '../core/model/types.ts';
import { isBlocked } from '../core/plan/tasks.ts';
import { buildToday, isOverdue } from '../core/plan/today.ts';
import { cx, fmtDay, fmtLength, fmtLong, fmtTime, fmtWeekday, plural } from '../lib/format.ts';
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
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 sm:p-5">
      <PageHeader eyebrow={fmtLong(today)} title="Today" />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Overdue" value={plan.overdue.length} tone={plan.overdue.length ? 'danger' : undefined} active={focus === 'overdue'} onClick={() => toggle('overdue')} />
        <Stat label="To do today" value={plan.today.length} active={focus === 'today'} onClick={() => toggle('today')} />
        <Stat label="Blocked" value={blocked.length} tone={blocked.length ? 'warning' : undefined} active={focus === 'blocked'} onClick={() => toggle('blocked')} />
        <div className="relative rounded-lg border border-border bg-surface px-4 py-3 shadow-surface">
          <div className="eyebrow">Planned work</div>
          <div className="tabular text-xl font-semibold">{plan.planned.minutes === null ? <span className="text-base text-muted">Unavailable</span> : fmtLength(plan.planned.minutes)}</div>
          <div className="text-xs text-muted">{plan.planned.total ? `${plan.planned.withLength} of ${plural(plan.planned.total, 'task')} with a length` : 'Nothing planned today'}</div>
          <div className="absolute top-1.5 right-1.5"><InfoTip label="About planned work" text="Adds up the length of today's tasks. Tasks without a length are not counted, so set one to make this useful." /></div>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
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
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Schedule" actions={<Button size="sm" variant="ghost" icon={<CalendarPlus className="size-4" />} onClick={() => setUi({ adding: { when: today, event: true } })}>Event</Button>}>
            {todays.length ? <ul className="flex flex-col gap-1">{todays.map((o) => <ScheduleRow key={o.key} o={o} colour={eventColour(o, items)} past={!!o.endTime && `${o.lastDay}T${o.endTime}` < now} />)}</ul> : <p className="py-2 text-sm text-muted">No events today.</p>}
          </Card>
          <Week today={today} tasks={tasks} occurrences={occurrences} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone, active, onClick }: { label: string; value: number; tone?: 'danger' | 'warning'; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cx('rounded-lg border bg-surface px-4 py-3 text-left shadow-surface hover:bg-surface-secondary', active ? 'border-highlight' : 'border-border')}>
      <div className="eyebrow">{label}</div>
      <div className={cx('tabular text-xl font-semibold', tone === 'danger' && 'text-danger', tone === 'warning' && 'text-warning')}>{value}</div>
      <div className="text-xs text-muted">{active ? 'Showing only these' : 'Show only these'}</div>
    </button>
  );
}

const TaskCard = ({ title, tasks, today }: { title: string; tasks: Task[]; today: string }) => (
  <Card title={<>{title} <span className="tabular font-normal text-muted">{tasks.length}</span></>} bodyClass="px-2! sm:px-2!">
    <ul>{tasks.map((t) => <TaskRow key={t.id} task={t} today={today} />)}</ul>
  </Card>
);

function ScheduleRow({ o, colour, past }: { o: Occurrence; colour: string | undefined; past: boolean }) {
  return (
    <li>
      <button type="button" onClick={() => select({ kind: 'event', id: o.eventId, at: o.key.slice(o.eventId.length + 1) })} className={cx('flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface-secondary', past && 'opacity-60')}>
        <span className="tabular w-16 shrink-0 text-sm text-muted">{o.startTime ? fmtTime(o.startTime) : 'All day'}</span>
        <Dot colour={colour} className="mt-1.5" />
        <span className="min-w-0">
          <span className="block break-words">{o.title}</span>
          {o.location && <span className="block truncate text-xs text-muted">{o.location}</span>}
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
      <ol className="grid grid-cols-7 gap-1">
        {days.map((d) => (
          <li key={d.day}>
            <button type="button" onClick={() => void go(`/calendar?day=${d.day}`)} aria-label={`${fmtDay(d.day, today)}: ${plural(d.events, 'event')}, ${plural(d.tasks, 'task')}`} className="flex w-full flex-col items-center gap-1 rounded-md py-1 hover:bg-surface-secondary">
              <span className="flex h-20 w-5 flex-col justify-end overflow-hidden rounded-sm bg-surface-secondary">
                <span style={{ height: `${(d.tasks / most) * 100}%` }} className="bg-(--layer-orange)" />
                <span style={{ height: `${(d.events / most) * 100}%` }} className={cx('bg-(--layer-blue)', d.tasks > 0 && d.events > 0 && 'border-t border-surface')} />
              </span>
              <span className="tabular text-xs font-medium">{d.events + d.tasks || '–'}</span>
              <span className={cx('text-xs', d.day === today ? 'font-semibold' : 'text-muted')}>{fmtWeekday(d.day)}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><Dot colour="blue" />Events</span>
        <span className="flex items-center gap-1.5"><Dot colour="orange" />Tasks</span>
      </div>
    </Card>
  );
}

function Welcome({ hasAreas, onImport }: { hasAreas: boolean; onImport: () => void }): ReactNode {
  const steps = [
    { icon: <CalendarPlus />, title: 'Bring in your calendar', body: 'Import a file from Google, Outlook or Apple. You see every change before it is saved.', action: <Button onClick={onImport}>Import a calendar</Button> },
    { icon: <Sparkles />, title: 'Set up your areas', body: 'Areas are the parts of life that never finish, such as home, work or health. Projects sit inside them.', action: hasAreas ? <span className="text-sm text-success">Areas are ready</span> : <Button onClick={addStarterAreas}>Add five to start</Button> },
    { icon: <Plus />, title: 'Write down the first thing', body: 'Type it the way you would say it: “Call movers tomorrow 3pm”.', action: <Button variant="primary" onClick={() => setUi({ adding: {} })}>Add a task</Button> },
  ];
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4 sm:py-10">
      <PageHeader title="Start your planner">Do these in any order.</PageHeader>
      {steps.map((s) => (
        <div key={s.title} className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4 shadow-surface">
          <span className="text-muted [&>svg]:size-5" aria-hidden>{s.icon}</span>
          <div className="min-w-48 flex-1">
            <h2 className="font-semibold">{s.title}</h2>
            <p className="text-sm text-muted">{s.body}</p>
          </div>
          {s.action}
        </div>
      ))}
    </div>
  );
}
