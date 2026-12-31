import { Ban, CalendarClock, Check, Circle, Clock, Flag, ListTree, Repeat } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Task } from '../core/model/types.ts';
import { isBlocked } from '../core/plan/tasks.ts';
import { isOverdue } from '../core/plan/today.ts';
import { colourVar, cx, fmtDay, fmtLength, fmtTime } from '../lib/format.ts';
import { toggleTask } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { taskColour } from '../state/selectors.ts';
import { select, useUi } from '../state/ui.ts';
import { Badge, Input } from './ui.tsx';

export const Dot = ({ colour, className }: { colour: string | null | undefined; className?: string }) => (
  <span aria-hidden className={cx('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: colourVar(colour) }} />
);

/** Text that saves when you leave it, press Enter, or pause typing. */
export function AutoText({ value, onSave, label, multiline, className, placeholder, required }: { value: string; onSave: (v: string) => void; label: string; multiline?: boolean; className?: string; placeholder?: string; required?: boolean }) {
  const [draft, setDraft] = useState(value);
  const latest = useRef({ draft, value, onSave });
  latest.current = { draft, value, onSave };
  useEffect(() => setDraft(value), [value]);
  const save = () => {
    const { draft: d, value: v, onSave: s } = latest.current;
    if (d === v) return;
    if (required && !d.trim()) return;
    s(d);
  };
  useEffect(() => {
    const t = setTimeout(save, 900);
    return () => clearTimeout(t);
  }, [draft]);
  useEffect(() => save, []);
  const shared = {
    value: draft, 'aria-label': label, placeholder,
    onBlur: () => {
      save();
      if (required && !draft.trim()) setDraft(value);
    },
  };
  return multiline ? (
    <textarea
      {...shared} rows={4} onChange={(e) => setDraft(e.target.value)}
      className={cx('w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-sm placeholder:text-muted focus:border-focus focus:outline-none', className)}
    />
  ) : (
    <Input {...shared} className={className} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  );
}

export function TaskCheck({ task }: { task: Task }) {
  const done = task.status === 'done';
  return (
    <button
      type="button" role="checkbox" aria-checked={done} aria-label={`${done ? 'Reopen' : 'Finish'} ${task.title}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleTask(task);
      }}
      className={cx('-m-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:text-foreground', done && 'text-success')}
    >
      <span className={cx('grid size-[18px] place-items-center rounded-full border-2 border-current', done && 'bg-success text-surface')}>{done && <Check className="size-3" strokeWidth={3.5} aria-hidden />}</span>
    </button>
  );
}

/** One task in any list. The whole row opens its details. */
export function TaskRow({ task, today, showPlace = true, indent = 0, after }: { task: Task; today: string; showPlace?: boolean; indent?: number; after?: ReactNode }) {
  const items = useItems();
  const open = useUi((s) => s.selection?.id === task.id);
  const project = task.projectId ? items.project[task.projectId] : undefined;
  const area = project?.areaId ? items.area[project.areaId] : task.areaId ? items.area[task.areaId] : undefined;
  const kids = Object.values(items.task).filter((t) => t.parentId === task.id);
  const late = isOverdue(task, today);
  const blocked = isBlocked(task, items.task);
  const done = task.status === 'done';
  return (
    <li
      className={cx('flex min-h-10 items-center gap-2 rounded-md border border-transparent px-2 py-1 hover:bg-surface-secondary', open && 'border-highlight/60 bg-surface-secondary')}
      style={indent ? { marginLeft: indent * 22 } : undefined}
    >
      <TaskCheck task={task} />
      <button type="button" onClick={() => select({ kind: 'task', id: task.id })} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5 py-0.5 text-left">
        <span className={cx('min-w-0 break-words', done && 'text-muted line-through')}>{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
          {blocked && <Badge tone="warning"><Ban className="size-3" aria-hidden />Blocked</Badge>}
          {task.status === 'doing' && <Badge tone="info"><Circle className="size-2 fill-current" aria-hidden />In progress</Badge>}
          {task.someday && !done && <Badge>Someday</Badge>}
          {task.at && <Meta icon={<Clock />}>{fmtTime(task.at)}</Meta>}
          {task.when && task.when !== today && !done && <Meta icon={<CalendarClock />} tone={late && !task.due ? 'danger' : undefined}>{late && !task.due ? `Planned ${fmtDay(task.when, today)}` : fmtDay(task.when, today)}</Meta>}
          {task.due && !done && <Meta icon={<Flag />} tone={late ? 'danger' : task.due === today ? 'warning' : undefined}>{late ? 'Overdue' : 'Due'} {fmtDay(task.due, today)}</Meta>}
          {task.durationMin && <span className="tabular">{fmtLength(task.durationMin)}</span>}
          {task.repeat && <Meta icon={<Repeat />}>Repeats</Meta>}
          {kids.length > 0 && <Meta icon={<ListTree />}><span className="tabular">{kids.filter((k) => k.status === 'done').length}/{kids.length}</span></Meta>}
          {showPlace && (project || area) && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Dot colour={taskColour(task, items)} className="size-2" />
              <span className="truncate">{project?.name ?? area?.name}</span>
            </span>
          )}
        </span>
      </button>
      {after}
    </li>
  );
}

function Meta({ icon, tone, children }: { icon: ReactNode; tone?: 'danger' | 'warning'; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap [&>svg]:size-3', tone === 'danger' && 'font-medium text-danger', tone === 'warning' && 'font-medium text-warning')}>{icon}{children}</span>;
}

/** A search box that adds a link to an existing record. */
export function LinkPicker({ label, options, onPick, empty }: { label: string; options: Array<{ id: string; title: string; hint?: string }>; onPick: (id: string) => void; empty: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const hits = options.filter((o) => o.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  const pick = (id: string) => {
    onPick(id);
    setQ('');
    setOpen(false);
  };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Input
        value={q} placeholder={label} aria-label={label} onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            // Picking can open a dialog; without this, the same key press would then close it.
            e.preventDefault();
            if (hits[0] && q.trim()) pick(hits[0].id);
          }
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-overlay p-1 shadow-overlay">
          {hits.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => pick(o.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-secondary">
                <span className="truncate">{o.title}</span>
                {o.hint && <span className="shrink-0 text-xs text-muted">{o.hint}</span>}
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-2 py-1.5 text-sm text-muted">{empty}</li>}
        </ul>
      )}
    </div>
  );
}
