import { ArrowLeft, Pencil, Plus } from 'lucide-react';
import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Dot, TaskRow } from '../components/bits.tsx';
import { Button, EmptyState, IconButton, Input, Segmented } from '../components/ui.tsx';
import type { Area, Project, Task } from '../core/model/types.ts';
import { colourVar, cx, fmtDay, plural } from '../lib/format.ts';
import { useNarrow } from '../lib/useNarrow.ts';
import { useToday } from '../lib/today.ts';
import { addArea, addProject, addTask, setTaskStatus } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { sorted } from '../state/selectors.ts';
import { select } from '../state/ui.ts';

const COLUMNS = [{ status: 'todo', label: 'To do' }, { status: 'doing', label: 'In progress' }, { status: 'done', label: 'Done' }] as const;

/** Left: areas and their projects. Right: the tasks of whichever is open. */
export default function Projects() {
  const items = useItems();
  const narrow = useNarrow();
  const [params, setParams] = useSearchParams();
  const project = items.project[params.get('project') ?? ''] as Project | undefined;
  // With room for both sides, the first area opens instead of an empty page.
  const area = (items.area[params.get('area') ?? ''] ?? (narrow || project ? undefined : sorted(items.area)[0])) as Area | undefined;
  const open = project ?? area;
  const go = (to: Record<string, string>) => setParams(to);
  return (
    <div className="page h-full min-h-0 flex-row! gap-3 pb-6!">
      {(!narrow || !open) && <Tree activeId={open?.id} onOpen={go} wide={narrow} />}
      {(!narrow || open) && (
        <div className="min-w-0 flex-1 overflow-y-auto rounded-xl max-[899px]:overflow-visible">
          {narrow && <Button size="sm" className="mb-3" icon={<ArrowLeft className="size-[18px]" />} onClick={() => go({})}>All projects</Button>}
          {project ? <Work key={project.id} project={project} /> : area ? <Work key={area.id} area={area} /> : <div className="rounded-xl bg-surface"><EmptyState title="Start with an area">Areas are parts of life, such as home or work. They hold projects, and projects hold tasks.</EmptyState></div>}
        </div>
      )}
    </div>
  );
}

function InlineAdd({ label, onAdd, autoFocus, large }: { label: string; onAdd: (name: string) => void; autoFocus?: boolean; large?: boolean }) {
  const [name, setName] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName('');
      }}
    >
      <Input autoFocus={autoFocus} className={cx(large && 'h-14 px-5')} aria-label={label} placeholder={label} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      <IconButton type="submit" label={`Save ${label.toLowerCase()}`} className={cx('bg-tint', large ? 'size-14' : 'size-11')}><Plus /></IconButton>
    </form>
  );
}

function Tree({ activeId, onOpen, wide }: { activeId?: string; onOpen: (to: Record<string, string>) => void; wide: boolean }) {
  const { area, project, task } = useItems();
  const [finished, setFinished] = useState(false);
  /** The area that is getting a new project. */
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const groups = [...sorted(area).map((a) => ({ area: a as Area | null, id: a.id })), { area: null, id: '' }];
  const progress = useMemo(() => {
    const m = new Map<string, { done: number; all: number }>();
    for (const t of Object.values(task)) {
      if (!t.projectId) continue;
      const p = m.get(t.projectId) ?? { done: 0, all: 0 };
      p.all++;
      if (t.status === 'done') p.done++;
      m.set(t.projectId, p);
    }
    return m;
  }, [task]);
  const doneCount = Object.values(project).filter((p) => p.status === 'done').length;

  return (
    <div className={cx('flex shrink-0 flex-col gap-3 rounded-xl bg-surface p-4', wide ? 'w-full self-start' : 'w-80 overflow-y-auto')}>
      <h1 className="px-3 pt-3 pb-2 text-[2.25rem] leading-none font-medium tracking-[-0.04em]">Projects</h1>
      {groups.map(({ area: a, id }) => {
        const inside = sorted(project).filter((p) => (p.areaId && area[p.areaId] ? p.areaId : '') === id && (finished || p.status !== 'done'));
        if (!a && !inside.length && Object.keys(area).length) return null;
        const loose = a ? Object.values(task).filter((t) => t.areaId === a.id && !t.projectId && !t.parentId && t.status !== 'done').length : 0;
        return (
          <section key={id || 'none'} aria-label={a?.name ?? 'No area'} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
            {a ? (
              <button type="button" onClick={() => onOpen({ area: a.id })} aria-current={activeId === a.id || undefined} className={cx('flex h-11 min-w-0 flex-1 items-center gap-3 rounded-md px-3 text-left font-medium transition-colors hover:bg-tint', activeId === a.id && 'bg-accent text-accent-foreground hover:bg-accent')}>
                <Dot colour={a.colour} className="size-3" />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                {loose > 0 && <span className="text-sm opacity-70" title="Tasks without a project">{loose}</span>}
              </button>
            ) : (
              <div className="flex-1 px-3 text-muted">No area</div>
            )}
              <IconButton label={`New project in ${a?.name ?? 'no area'}`} aria-expanded={addingTo === id} onClick={() => setAddingTo(addingTo === id ? null : id)}><Plus /></IconButton>
            </div>
            {inside.map((p) => {
              const n = progress.get(p.id);
              return (
                <button key={p.id} type="button" onClick={() => onOpen({ project: p.id })} aria-current={activeId === p.id || undefined} className={cx('flex h-10 items-center gap-2 rounded-md pr-3 pl-9 pointer-coarse:h-11 text-left transition-colors', activeId === p.id ? 'bg-accent text-accent-foreground' : cx('hover:bg-tint', p.status !== 'active' && 'text-muted'))}>
                  <span className={cx('min-w-0 flex-1 truncate', p.status === 'done' && 'line-through')}>{p.name}</span>
                  {p.status === 'someday' && <span className="text-sm">Someday</span>}
                  {n && <span className="text-sm opacity-70">{n.done}/{n.all}</span>}
                </button>
              );
            })}
            {addingTo === id && <div className="mt-1 pl-9"><InlineAdd autoFocus label="New project" onAdd={(name) => { setAddingTo(null); onOpen({ project: addProject(name, a?.id ?? null).id }); }} /></div>}
          </section>
        );
      })}
      <div className="mt-auto flex flex-col gap-2 pt-2">
        <InlineAdd label="New area" onAdd={(name) => onOpen({ area: addArea(name).id })} />
        {doneCount > 0 && <Button size="sm" variant="ghost" onClick={() => setFinished(!finished)}>{finished ? 'Hide' : 'Show'} {plural(doneCount, 'finished project')}</Button>}
      </div>
    </div>
  );
}

function Work({ project, area }: { project?: Project; area?: Area }) {
  const items = useItems();
  const today = useToday();
  // On a phone the project list is hidden, so this is the page's main heading.
  const Heading = useNarrow() ? 'h1' : 'h2';
  const [mode, setMode] = useState<'list' | 'board'>('list');
  const [showDone, setShowDone] = useState(false);
  const mine = sorted(items.task).filter((t) => (project ? t.projectId === project.id : t.areaId === area!.id && !t.projectId));
  const done = mine.filter((t) => t.status === 'done').length;
  const home = project ? { projectId: project.id } : { areaId: area!.id };
  const colour = area?.colour ?? (project?.areaId ? items.area[project.areaId]?.colour : undefined);
  const facts = project ? [project.start && `Starts ${fmtDay(project.start, today)}`, project.due && `Due ${fmtDay(project.due, today)}`].filter(Boolean).join(' · ') : 'Tasks without a project';

  const ids = new Set(mine.map((t) => t.id));
  const row = (t: Task, depth: number): ReactNode[] => {
    if (t.status === 'done' && !showDone) return [];
    return [<TaskRow key={t.id} task={t} today={today} showPlace={false} indent={depth} />, ...mine.filter((k) => k.parentId === t.id).flatMap((k) => row(k, depth + 1))];
  };
  const rows = mine.filter((t) => !t.parentId || !ids.has(t.parentId)).flatMap((t) => row(t, 0));

  return (
    <div className="flex flex-col gap-3">
      <header className="on-pigment flex min-h-64 flex-col justify-between gap-8 rounded-xl p-5 sm:p-8" style={{ background: colourVar(colour) }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium">{project ? (items.area[project.areaId ?? '']?.name ?? 'Project') : 'Area'}</p>
          <div className="flex items-center gap-2">
            <Segmented size="sm" label="Layout" value={mode} onChange={setMode} options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} />
            <IconButton label="Edit details" className="size-11 bg-tint" onClick={() => select({ kind: project ? 'project' : 'area', id: (project ?? area)!.id })}><Pencil /></IconButton>
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <Heading className="headline break-words">{project?.name ?? area!.name}</Heading>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {mine.length > 0 && (
              <div role="progressbar" aria-label="Finished tasks" aria-valuemin={0} aria-valuemax={mine.length} aria-valuenow={done} className="h-2.5 min-w-40 flex-1 overflow-hidden rounded-full bg-tint-strong">
                <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(done / mine.length) * 100}%` }} />
              </div>
            )}
            {mine.length > 0 && <span className="font-medium">{done} of {mine.length} done</span>}
            {facts && <span className="text-muted">{facts}</span>}
          </div>
        </div>
      </header>

      {mode === 'board' ? (
        <Board tasks={mine} home={home} />
      ) : (
        <>
          <div className="flex flex-col gap-2 rounded-xl bg-surface p-3 sm:p-4">
          {rows.length > 0 && <ul className="flex flex-col">{rows}</ul>}
          {!rows.length && <EmptyState title={done ? 'Everything here is done' : 'No tasks yet'}>{done ? undefined : 'Add the first small step.'}</EmptyState>}
          <InlineAdd large label="New task" onAdd={(title) => addTask({ title, ...home })} />
          {done > 0 && <Button size="sm" variant="ghost" className="self-start" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} {plural(done, 'finished task')}</Button>}
          </div>
        </>
      )}
    </div>
  );
}

function Board({ tasks, home }: { tasks: Task[]; home: Partial<Task> }) {
  const today = useToday();
  const { task } = useItems();
  const onDrop = (status: Task['status']) => (e: DragEvent) => {
    const t = task[e.dataTransfer.getData('text/planner-task')];
    if (!t) return;
    e.preventDefault();
    setTaskStatus(t, status);
  };
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {COLUMNS.map((c) => {
        const mine = tasks.filter((t) => t.status === c.status);
        return (
          <section key={c.status} aria-label={c.label} onDragOver={(e) => e.dataTransfer.types.includes('text/planner-task') && e.preventDefault()} onDrop={onDrop(c.status)} className="flex min-h-48 flex-col gap-3 rounded-xl bg-surface p-3">
            <h3 className="title px-3 pt-3">{c.label} <sup className="text-xs text-muted">{mine.length}</sup></h3>
            <ul className="flex flex-col gap-1.5">
              {mine.map((t) => (
                <div key={t.id} role="presentation" draggable onDragStart={(e) => e.dataTransfer.setData('text/planner-task', t.id)} className="cursor-grab rounded-md bg-tint">
                  <TaskRow task={t} today={today} showPlace={false} />
                </div>
              ))}
            </ul>
            {c.status === 'todo' && <InlineAdd label="New task" onAdd={(title) => addTask({ title, ...home })} />}
          </section>
        );
      })}
    </div>
  );
}
