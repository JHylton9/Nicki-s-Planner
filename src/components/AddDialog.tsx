import { useEffect, useMemo, useState } from 'react';
import { addDays, addWallMinutes } from '../core/dates/dates.ts';
import { parseQuickAdd } from '../core/plan/quickAdd.ts';
import { fmtDay, fmtLength, fmtTime, VIEWER_TZ } from '../lib/format.ts';
import { useToday } from '../lib/today.ts';
import { addEvent, addTask } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { select, setUi, useUi } from '../state/ui.ts';
import { Badge, Button, Input, Modal, Segmented } from './ui.tsx';

/** One line in, one task or event out. What was understood is shown before anything is saved. */
export function AddDialog() {
  const adding = useUi((s) => s.adding);
  const { project, area } = useItems();
  const today = useToday();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'task' | 'event'>('task');
  useEffect(() => {
    if (!adding) return;
    setText('');
    setKind(adding.event ? 'event' : 'task');
  }, [adding]);

  const read = useMemo(() => {
    const active = Object.values(project).filter((p) => p.status !== 'done');
    const r = parseQuickAdd(text, { today, projects: active, areas: Object.values(area) });
    return {
      ...r, when: r.when ?? (r.due ? null : (adding?.when ?? null)), at: r.at ?? (r.when ? null : (adding?.at ?? null)),
      projectId: r.projectId ?? adding?.projectId ?? null, areaId: r.areaId ?? adding?.areaId ?? null,
    };
  }, [text, project, area, today, adding]);

  const close = () => setUi({ adding: null });
  const save = (openAfter: boolean) => {
    if (!read.title) return;
    if (kind === 'task') {
      const t = addTask({ ...read, areaId: read.projectId ? null : read.areaId }, `Added "${read.title}"`);
      if (openAfter) select({ kind: 'task', id: t.id });
    } else {
      const day = read.when ?? read.due ?? today;
      const start = read.at ? `${day}T${read.at}` : day;
      const e = addEvent({ title: read.title, allDay: !read.at, start, end: read.at ? addWallMinutes(start, read.durationMin ?? 60) : addDays(day, 1), projectId: read.projectId }, VIEWER_TZ);
      if (openAfter) select({ kind: 'event', id: e.id });
    }
    close();
  };
  const place = read.projectId ? project[read.projectId]?.name : read.areaId ? area[read.areaId]?.name : null;

  return (
    <Modal
      open={!!adding} onClose={close} title="Add to your planner"
      footer={
        <>
          <Button onClick={() => save(true)} disabled={!read.title}>Add and open</Button>
          <Button variant="primary" onClick={() => save(false)} disabled={!read.title}>Add {kind}</Button>
        </>
      }
    >
      <form className="flex flex-col items-start gap-4" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'task', label: 'Task' }, { value: 'event', label: 'Event' }]} />
        <Input autoFocus className="h-18 px-5 text-xl tracking-[-0.02em]" aria-label="What do you want to add?" value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'task' ? 'Call movers tomorrow 3pm 30m #move' : 'Dentist fri 9:30am 1h'} />
        <div className="flex min-h-7 flex-wrap items-center gap-2" aria-live="polite">
          {read.when && <Badge tone="info">{fmtDay(read.when, today)}{read.at && `, ${fmtTime(read.at)}`}</Badge>}
          {read.durationMin && <Badge tone="info">{fmtLength(read.durationMin)}</Badge>}
          {read.due && <Badge tone="warning">Due {fmtDay(read.due, today)}</Badge>}
          {place && <Badge>{place}</Badge>}
          {!read.when && !read.due && !place && <span className="text-sm text-muted">{kind === 'task' ? 'With no date or project, it goes to your inbox.' : 'With no date, it goes on today.'}</span>}
        </div>
        <p className="text-sm text-muted">Finish with a day, time or length. Use “due fri” for a deadline, #project or @area to file it.</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
