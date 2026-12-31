import { Ban, CalendarDays, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AREA_COLOURS, type AreaColour } from '../config/colours.ts';
import { expandEvent } from '../core/calendar/expand.ts';
import { addDays, addWallMinutes, diffDays, wallMinutesBetween } from '../core/dates/dates.ts';
import { REPEAT_UNITS, type Area, type CalendarEvent, type Project, type Repeat, type Task } from '../core/model/types.ts';
import { isBlocked, wouldCycle } from '../core/plan/tasks.ts';
import { cx, fmtDate, fmtDay, fmtTime, plural, VIEWER_TZ } from '../lib/format.ts';
import { useNarrow, useRoomy } from '../lib/useNarrow.ts';
import { useToday } from '../lib/today.ts';
import { addTask, edit, editTask, removeArea, removeEvent, removeProject, removeTask, setTaskStatus } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { sorted } from '../state/selectors.ts';
import { select, useUi } from '../state/ui.ts';
import { AutoText, Dot, LinkPicker, TaskRow } from './bits.tsx';
import { Button, Checkbox, Drawer, Field, IconButton, Input, KeyValue, Notice, SectionTitle, Segmented, Select } from './ui.tsx';

export function DetailPanel() {
  const s = useUi((u) => u.selection);
  const items = useItems();
  const narrow = useNarrow();
  const docked = useRoomy();
  const record = s && s.kind !== 'calendar' ? items[s.kind][s.id] : undefined;
  useEffect(() => {
    if (s && !record) select(null);
  }, [s, record]);
  if (!s || !record) return null;
  const titles = { task: 'Task', project: 'Project', area: 'Area', event: 'Event', calendar: 'Calendar' };
  return (
    <Drawer open onClose={() => select(null)} title={titles[s.kind]} docked={docked} width={narrow ? 'w-full' : !docked ? 'w-[27rem] rounded-l-xl' : 'mt-(--bar) mr-(--edge) mb-6 w-[26rem]'}>
      <div key={s.id} className="flex flex-col gap-8 px-6 pt-2 pb-7">
        {s.kind === 'task' && <TaskDetail t={record as Task} />}
        {s.kind === 'project' && <ProjectDetail p={record as Project} />}
        {s.kind === 'area' && <AreaDetail a={record as Area} />}
        {s.kind === 'event' && <EventDetail e={record as CalendarEvent} at={s.at} />}
      </div>
    </Drawer>
  );
}

const Remove = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <Button variant="ghost" className="-ml-5 self-start text-danger!" icon={<Trash2 className="size-[18px]" />} onClick={onClick}>{children}</Button>
);
const DateInput = ({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) => (
  <Field label={label}><Input type="date" value={value ?? ''} onChange={(e) => (e.target.value === '' || e.target.value > '1900') && onChange(e.target.value || null)} /></Field>
);

/** Picks a project, or an area for tasks that need no project. */
function PlaceSelect({ projectId, areaId, onChange }: { projectId: string | null; areaId: string | null; onChange: (p: { projectId: string | null; areaId: string | null }) => void }) {
  const { project, area } = useItems();
  return (
    <Field label="Project or area">
      <Select
        value={projectId ? `p:${projectId}` : areaId ? `a:${areaId}` : ''}
        onChange={(e) => onChange({ projectId: e.target.value.startsWith('p:') ? e.target.value.slice(2) : null, areaId: e.target.value.startsWith('a:') ? e.target.value.slice(2) : null })}
      >
        <option value="">None</option>
        <optgroup label="Projects">{sorted(project).filter((p) => p.status !== 'done' || p.id === projectId).map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup>
        <optgroup label="Areas">{sorted(area).map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}</optgroup>
      </Select>
    </Field>
  );
}

function Linked({ icon, title, hint, onOpen, onRemove, removeLabel }: { icon: ReactNode; title: string; hint?: string; onOpen: () => void; onRemove?: () => void; removeLabel?: string }) {
  return (
    <li className="flex items-center gap-2.5 rounded-md bg-tint py-1 pr-1 pl-3.5 [&>svg]:size-[18px] [&>svg]:shrink-0">
      {icon}
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate py-1.5 text-left font-medium hover:underline">{title}</button>
      {hint && <span className="text-sm text-muted">{hint}</span>}
      {onRemove && <IconButton label={removeLabel ?? 'Remove link'} className="size-9! pointer-coarse:size-11!" onClick={onRemove}><X /></IconButton>}
    </li>
  );
}

function SubtaskAdd({ parent }: { parent: Task }) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        addTask({ title: title.trim(), parentId: parent.id, projectId: parent.projectId, areaId: parent.areaId });
        setTitle('');
      }}
    >
      <Input aria-label="New sub-task" placeholder="Add a sub-task" value={title} onChange={(e) => setTitle(e.target.value)} />
      <IconButton label="Add sub-task" type="submit" className="size-11 bg-tint"><Plus /></IconButton>
    </form>
  );
}

function TaskDetail({ t }: { t: Task }) {
  const items = useItems();
  const today = useToday();
  const parent = t.parentId ? items.task[t.parentId] : undefined;
  const kids = sorted(items.task).filter((x) => x.parentId === t.id);
  const blockers = t.blockedBy.map((id) => items.task[id]).filter(Boolean);
  const blocks = Object.values(items.task).filter((x) => x.blockedBy.includes(t.id));
  const events = t.eventIds.map((id) => items.event[id]).filter(Boolean);
  const canBlock = sorted(items.task).filter((x) => x.status !== 'done' && !t.blockedBy.includes(x.id) && !wouldCycle(t.id, x.id, items.task));
  const base = t.when ?? t.due;
  const setRepeat = (r: Omit<Repeat, 'anchor'> | null) => editTask(t.id, { repeat: r && base ? { ...r, anchor: base } : null });
  const place = (id: string | null) => (id ? items.project[id]?.name : undefined);

  return (
    <>
      <div className="flex flex-col items-start gap-4">
        {parent && <button type="button" className="-mb-2 text-left text-sm text-muted hover:underline" onClick={() => select({ kind: 'task', id: parent.id })}>Part of “{parent.title}”</button>}
        <AutoText label="Title" required value={t.title} onSave={(title) => editTask(t.id, { title })} heading />
        <Segmented label="Status" value={t.status} onChange={(s) => setTaskStatus(t, s)} options={[{ value: 'todo', label: 'To do' }, { value: 'doing', label: 'In progress' }, { value: 'done', label: 'Done' }]} />
        {isBlocked(t, items.task) && <Notice tone="warning" className="w-full">Waiting for {plural(blockers.filter((b) => b.status !== 'done').length, 'other task')} to finish.</Notice>}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <DateInput label="Start on" value={t.when} onChange={(when) => editTask(t.id, { when, someday: when ? false : t.someday })} />
        <DateInput label="Deadline" value={t.due} onChange={(due) => editTask(t.id, { due })} />
        <Field label="Time"><Input type="time" value={t.at ?? ''} disabled={!t.when} onChange={(e) => editTask(t.id, { at: e.target.value || null })} /></Field>
        <Field label="Length">
          <Select value={t.durationMin ?? ''} onChange={(e) => editTask(t.id, { durationMin: e.target.value ? +e.target.value : null })}>
            <option value="">Not set</option>
            {[...new Set([5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 480, ...(t.durationMin ? [t.durationMin] : [])])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${+(m / 60).toFixed(2)} h`}</option>)}
          </Select>
        </Field>
        <Field label="Repeat">
          <Select disabled={!base} value={t.repeat ? t.repeat.unit : ''} onChange={(e) => setRepeat(e.target.value ? { every: t.repeat?.every ?? 1, unit: e.target.value as Repeat['unit'] } : null)}>
            <option value="">{base ? 'Never' : 'Set a date first'}</option>
            {REPEAT_UNITS.map((u) => <option key={u} value={u}>{{ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[u]}</option>)}
          </Select>
        </Field>
        {t.repeat && (
          <Field label={`Every how many ${t.repeat.unit}s`}>
            <Input type="number" min={1} max={999} value={t.repeat.every} onChange={(e) => +e.target.value >= 1 && setRepeat({ unit: t.repeat!.unit, every: Math.min(999, Math.floor(+e.target.value)) })} />
          </Field>
        )}
        <div className="col-span-2"><PlaceSelect projectId={t.projectId} areaId={t.areaId} onChange={(p) => editTask(t.id, p)} /></div>
        {!t.when && <Checkbox className="col-span-2" checked={t.someday} onChange={(someday) => editTask(t.id, { someday })} label="Someday: keep it out of the way for now" />}
      </div>

      <Field label="Notes"><AutoText multiline label="Notes" value={t.notes} onSave={(notes) => editTask(t.id, { notes })} /></Field>

      <section className="flex flex-col gap-3">
        <SectionTitle>Sub-tasks</SectionTitle>
        {kids.length > 0 && <ul className="-mx-3">{kids.map((k) => <TaskRow key={k.id} task={k} today={today} showPlace={false} />)}</ul>}
        <SubtaskAdd parent={t} />
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Waits for</SectionTitle>
        {blockers.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {blockers.map((b) => (
              <Linked key={b.id} icon={<Ban className={b.status === 'done' ? 'text-muted' : 'text-warning'} />} title={b.title} hint={b.status === 'done' ? 'Done' : undefined}
                onOpen={() => select({ kind: 'task', id: b.id })} removeLabel={`Stop waiting for ${b.title}`} onRemove={() => editTask(t.id, { blockedBy: t.blockedBy.filter((x) => x !== b.id) })} />
            ))}
          </ul>
        )}
        <LinkPicker label="Find a task that must finish first" empty="No other open tasks" options={canBlock.map((x) => ({ id: x.id, title: x.title, hint: place(x.projectId) }))} onPick={(id) => editTask(t.id, { blockedBy: [...t.blockedBy, id] })} />
        {blocks.length > 0 && (
          <>
            <div className="mt-1 text-sm text-muted">Holding up</div>
            <ul className="flex flex-col gap-1.5">{blocks.map((b) => <Linked key={b.id} icon={<Ban className="text-muted" />} title={b.title} onOpen={() => select({ kind: 'task', id: b.id })} />)}</ul>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Linked events</SectionTitle>
        {events.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {events.map((e) => <Linked key={e.id} icon={<CalendarDays />} title={e.title} hint={fmtDay(e.start.slice(0, 10), today)} onOpen={() => select({ kind: 'event', id: e.id })} removeLabel={`Unlink ${e.title}`} onRemove={() => editTask(t.id, { eventIds: t.eventIds.filter((x) => x !== e.id) })} />)}
          </ul>
        )}
        <LinkPicker label="Find an event to link" empty="No events yet" options={Object.values(items.event).filter((e) => !t.eventIds.includes(e.id)).sort((a, b) => b.start.localeCompare(a.start)).map((e) => ({ id: e.id, title: e.title, hint: fmtDate(e.start.slice(0, 10)) }))} onPick={(id) => editTask(t.id, { eventIds: [...t.eventIds, id] })} />
      </section>

      <Remove onClick={() => removeTask(t)}>Delete task</Remove>
    </>
  );
}

function ProjectDetail({ p }: { p: Project }) {
  const items = useItems();
  const today = useToday();
  const tasks = Object.values(items.task).filter((t) => t.projectId === p.id);
  const events = Object.values(items.event).filter((e) => e.projectId === p.id);
  return (
    <>
      <AutoText label="Name" required value={p.name} onSave={(name) => edit.project(p, { name })} heading />
      <Segmented label="Status" value={p.status} onChange={(status) => edit.project(p, { status })} options={[{ value: 'active', label: 'Active' }, { value: 'someday', label: 'Someday' }, { value: 'done', label: 'Done' }]} />
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <DateInput label="Starts" value={p.start} onChange={(start) => edit.project(p, { start })} />
        <DateInput label="Deadline" value={p.due} onChange={(due) => edit.project(p, { due })} />
        <Field label="Area" className="col-span-2">
          <Select value={p.areaId ?? ''} onChange={(e) => edit.project(p, { areaId: e.target.value || null })}>
            <option value="">None</option>
            {sorted(items.area).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
      </div>
      <KeyValue items={[['Finished', tasks.length ? `${tasks.filter((t) => t.status === 'done').length} of ${plural(tasks.length, 'task')}` : 'No tasks yet'], ['Blocked', tasks.filter((t) => isBlocked(t, items.task)).length]]} />
      <Field label="Notes"><AutoText multiline label="Notes" value={p.notes} onSave={(notes) => edit.project(p, { notes })} /></Field>
      {events.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionTitle>Linked events</SectionTitle>
          <ul className="flex flex-col gap-1.5">{events.map((e) => <Linked key={e.id} icon={<CalendarDays />} title={e.title} hint={fmtDay(e.start.slice(0, 10), today)} onOpen={() => select({ kind: 'event', id: e.id })} />)}</ul>
        </section>
      )}
      <Remove onClick={() => removeProject(p)}>Delete project</Remove>
    </>
  );
}

export function ColourPicker({ value, onChange }: { value: AreaColour; onChange: (c: AreaColour) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-1">
      {AREA_COLOURS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} title={c} onClick={() => onChange(c)} className={cx('grid size-11 place-items-center rounded-md transition-colors hover:bg-tint', c === value && 'bg-tint ring-2 ring-focus')}>
          <Dot colour={c} className="size-6" />
        </button>
      ))}
    </div>
  );
}

function AreaDetail({ a }: { a: Area }) {
  return (
    <>
      <AutoText label="Name" required value={a.name} onSave={(name) => edit.area(a, { name })} heading />
      <ColourPicker value={a.colour} onChange={(colour) => edit.area(a, { colour })} />
      <Remove onClick={() => removeArea(a)}>Delete area</Remove>
    </>
  );
}

const SIMPLE_REPEATS: Record<string, string> = { 'FREQ=DAILY': 'Every day', 'FREQ=WEEKLY': 'Every week', 'FREQ=MONTHLY': 'Every month', 'FREQ=YEARLY': 'Every year' };

function EventDetail({ e, at }: { e: CalendarEvent; at?: string }) {
  const items = useItems();
  const today = useToday();
  const calendar = items.calendar[e.calendarId];
  const own = calendar?.source !== 'import';
  const tasks = Object.values(items.task).filter((t) => t.eventIds.includes(e.id));
  const day = e.start.slice(0, 10);
  const time = e.start.slice(11);
  /** Moves the start and keeps the length. */
  const move = (start: string) => edit.event(e, { start, end: e.allDay ? addDays(start, diffDays(e.start, e.end)) : addWallMinutes(start, wallMinutesBetween(e.start, e.end)) });
  // The same clock the calendar uses, whatever zone the event was written in.
  const from = at?.slice(0, 10) ?? day;
  const seen = expandEvent(e, addDays(from, -2), addDays(from, 2), VIEWER_TZ).find((o) => !at || o.key.endsWith(`@${at}`)) ;

  return (
    <>
      {own ? (
        <>
          <AutoText label="Title" required value={e.title} onSave={(title) => edit.event(e, { title })} heading />
          <Checkbox
            label="All day" checked={e.allDay}
            onChange={(allDay) => edit.event(e, allDay ? { allDay, start: day, end: addDays(day, 1), tz: null, exdates: [], overrides: [] } : { allDay, start: `${day}T09:00`, end: `${day}T10:00`, tz: VIEWER_TZ, exdates: [], overrides: [] })}
          />
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            <DateInput label={e.rrule ? 'First date' : 'Date'} value={day} onChange={(d) => d && move(e.allDay ? d : `${d}T${time}`)} />
            {e.allDay ? (
              <DateInput label="Last day" value={addDays(e.end, -1)} onChange={(d) => d && d >= day && edit.event(e, { end: addDays(d, 1) })} />
            ) : (
              <>
                <Field label="Starts"><Input type="time" value={time} onChange={(x) => x.target.value && move(`${day}T${x.target.value}`)} /></Field>
                <Field label="Ends">
                  <Input type="time" value={e.end.slice(11)} onChange={(x) => x.target.value && edit.event(e, { end: `${x.target.value > time ? day : addDays(day, 1)}T${x.target.value}` })} />
                </Field>
              </>
            )}
            <Field label="Repeat">
              <Select value={e.rrule ?? ''} onChange={(x) => edit.event(e, { rrule: x.target.value || null, exdates: [], overrides: [] })}>
                <option value="">Never</option>
                {Object.entries(SIMPLE_REPEATS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
          </div>
          {e.tz && e.tz !== VIEWER_TZ && <p className="text-sm text-muted">Times are in {e.tz}.</p>}
          <Field label="Place"><AutoText label="Place" value={e.location} onSave={(location) => edit.event(e, { location })} /></Field>
          <Field label="Notes"><AutoText multiline label="Notes" value={e.notes} onSave={(notes) => edit.event(e, { notes })} /></Field>
        </>
      ) : (
        <>
          <h2 className="text-[1.75rem] leading-[1.1] font-medium tracking-[-0.03em] break-words">{seen?.title ?? e.title}</h2>
          {e.missing && <Notice tone="warning" title="No longer in the calendar file">The last import did not include this event. It is kept until you delete it.</Notice>}
          <KeyValue
            items={[
              ['When', seen ? `${fmtDate(seen.day)}${seen.lastDay !== seen.day ? ` to ${fmtDate(seen.lastDay)}` : ''}${seen.startTime ? `, ${fmtTime(seen.startTime)} to ${fmtTime(seen.endTime!)}` : ''}` : fmtDate(day)],
              ['Repeats', e.rrule ? (SIMPLE_REPEATS[e.rrule] ?? 'Yes') : 'No'], ['Place', (seen?.location ?? e.location) || null],
              ['Calendar', <span key="c" className="inline-flex items-center gap-1.5"><Dot colour={calendar?.colour} />{calendar?.name}</span>],
            ]}
          />
          {e.notes && <p className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">{e.notes}</p>}
          <p className="text-sm text-muted">Change this event in its original calendar, then import again.</p>
        </>
      )}
      <Field label="Project">
        <Select value={e.projectId ?? ''} onChange={(x) => edit.event(e, { projectId: x.target.value || null })}>
          <option value="">None</option>
          {sorted(items.project).filter((p) => p.status !== 'done' || p.id === e.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      <section className="flex flex-col gap-3">
        <SectionTitle actions={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => select({ kind: 'task', id: addTask({ title: `Prepare for ${e.title}`.slice(0, 1000), due: seen?.day ?? day, eventIds: [e.id], projectId: e.projectId }).id })}>Add a task</Button>}>Tasks for this event</SectionTitle>
        {tasks.length > 0 ? <ul className="-mx-3">{tasks.map((t) => <TaskRow key={t.id} task={t} today={today} showPlace={false} />)}</ul> : <p className="text-muted">Nothing to prepare yet.</p>}
      </section>
      <div className="flex flex-col">
        {own && at && e.rrule && <Remove onClick={() => removeEvent(e, at)}>Skip this date</Remove>}
        <Remove onClick={() => removeEvent(e)}>{e.rrule ? 'Delete all dates' : 'Delete event'}</Remove>
      </div>
    </>
  );
}
