import { ArrowLeft, FolderPlus, Info, Pencil, Plus } from 'lucide-react';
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
import { select, setUi } from '../state/ui.ts';

const COLUMNS = [{ status: 'todo', label: 'To do' }, { status: 'doing', label: 'In progress' }, { status: 'done', label: 'Done' }] as const;

/** Left: areas and their projects. Right: the tasks of whichever is open. */
export default function Projects() {
  const items = useItems();
  const narrow = useNarrow();
  const [params, setParams] = useSearchParams();
  const project = items.project[params.get('project') ?? ''] as Project | undefined;
  const area = items.area[params.get('area') ?? ''] as Area | undefined;
  const open = project ?? area;
  const go = (to: Record<string, string>) => setParams(to);
  return (
    <div className="flex h-full min-h-0">
      {(!narrow || !open) && <Tree activeId={open?.id} onOpen={go} wide={narrow} />}
      {(!narrow || open) && (
        <div className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-5">
          {narrow && <Button size="sm" variant="ghost" className="mb-2" icon={<ArrowLeft className="size-4" />} onClick={() => go({})}>All projects</Button>}
          {project ? <Work key={project.id} project={project} /> : area ? <Work key={area.id} area={area} /> : <EmptyState title="Pick a project" icon={<Info />}>Areas hold projects, and projects hold tasks. Tasks that need no project can sit in an area directly.</EmptyState>}
        </div>
      )}
    </div>
  );
}

function InlineAdd({ label, onAdd, icon }: { label: string; onAdd: (name: string) => void; icon: ReactNode }) {
  const [name, setName] = useState('');
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName('');
      }}
    >
      <Input aria-label={label} placeholder={label} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      <IconButton type="submit" label={`Save ${label.toLowerCase()}`} className="size-9 shrink-0 border border-border">{icon}</IconButton>
    </form>
  );
}

function Tree({ activeId, onOpen, wide }: { activeId?: string; onOpen: (to: Record<string, string>) => void; wide: boolean }) {
  const { area, project, task } = useItems();
  const [finished, setFinished] = useState(false);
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
    <div className={cx('flex shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-surface p-3', wide ? 'w-full border-r-0' : 'w-72')}>
      <h1 className="text-lg font-semibold">Projects</h1>
      {groups.map(({ area: a, id }) => {
        const inside = sorted(project).filter((p) => (p.areaId && area[p.areaId] ? p.areaId : '') === id && (finished || p.status !== 'done'));
        if (!a && !inside.length && Object.keys(area).length) return null;
        const loose = a ? Object.values(task).filter((t) => t.areaId === a.id && !t.projectId && !t.parentId && t.status !== 'done').length : 0;
        return (
          <section key={id || 'none'} aria-label={a?.name ?? 'No area'} className="flex flex-col gap-0.5">
            {a ? (
              <button type="button" onClick={() => onOpen({ area: a.id })} aria-current={activeId === a.id || undefined} className={cx('flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-surface-secondary', activeId === a.id && 'bg-surface-secondary')}>
                <Dot colour={a.colour} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                {loose > 0 && <span className="tabular text-xs font-normal text-muted" title="Tasks without a project">{loose}</span>}
              </button>
            ) : (
              <div className="eyebrow px-2 py-1">No area</div>
            )}
            {inside.map((p) => {
              const n = progress.get(p.id);
              return (
                <button key={p.id} type="button" onClick={() => onOpen({ project: p.id })} aria-current={activeId === p.id || undefined} className={cx('flex items-center gap-2 rounded-md py-1.5 pr-2 pl-6.5 text-left text-sm hover:bg-surface-secondary', activeId === p.id && 'bg-surface-secondary', p.status !== 'active' && 'text-muted')}>
                  <span className={cx('min-w-0 flex-1 truncate', p.status === 'done' && 'line-through')}>{p.name}</span>
                  {p.status === 'someday' && <span className="text-xs">Someday</span>}
                  {n && <span className="tabular text-xs text-muted">{n.done}/{n.all}</span>}
                </button>
              );
            })}
            <div className="mt-0.5 pl-6.5"><InlineAdd label="New project" icon={<FolderPlus />} onAdd={(name) => onOpen({ project: addProject(name, a?.id ?? null).id })} /></div>
          </section>
        );
      })}
      <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3">
        <InlineAdd label="New area" icon={<Plus />} onAdd={(name) => onOpen({ area: addArea(name).id })} />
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
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{project ? (items.area[project.areaId ?? '']?.name ?? 'Project') : 'Area'}</div>
          <Heading className="flex items-center gap-2 text-[1.25rem] leading-tight font-semibold"><Dot colour={colour} />{project?.name ?? area!.name}
            <IconButton label="Edit details" onClick={() => select({ kind: project ? 'project' : 'area', id: (project ?? area)!.id })}><Pencil /></IconButton>
          </Heading>
          {facts && <p className="text-sm text-muted">{facts}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Segmented size="sm" label="Layout" value={mode} onChange={setMode} options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} />
          <Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setUi({ adding: home })}>Task</Button>
        </div>
      </div>

      {mine.length > 0 && (
        <div className="flex items-center gap-3">
          <div role="progressbar" aria-label="Finished tasks" aria-valuemin={0} aria-valuemax={mine.length} aria-valuenow={done} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-secondary">
            <div className="h-full rounded-full" style={{ width: `${(done / mine.length) * 100}%`, background: colourVar(colour) }} />
          </div>
          <span className="tabular text-xs text-muted">{done} of {mine.length} done</span>
        </div>
      )}

      {mode === 'board' ? (
        <Board tasks={mine} home={home} />
      ) : (
        <>
          {rows.length > 0 && <ul className="flex flex-col rounded-lg border border-border bg-surface p-1.5 shadow-surface">{rows}</ul>}
          {!rows.length && <EmptyState title={done ? 'Everything here is done' : 'No tasks yet'}>{done ? undefined : 'Add the first small step.'}</EmptyState>}
          <InlineAdd label="New task" icon={<Plus />} onAdd={(title) => addTask({ title, ...home })} />
          {done > 0 && <Button size="sm" variant="ghost" className="self-start" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} {plural(done, 'finished task')}</Button>}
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
          <section key={c.status} aria-label={c.label} onDragOver={(e) => e.dataTransfer.types.includes('text/planner-task') && e.preventDefault()} onDrop={onDrop(c.status)} className="flex min-h-32 flex-col gap-1 rounded-lg border border-border bg-surface p-2 shadow-surface">
            <h3 className="px-2 py-1 text-sm font-semibold">{c.label} <span className="tabular font-normal text-muted">{mine.length}</span></h3>
            <ul className="flex flex-col gap-1">
              {mine.map((t) => (
                <div key={t.id} role="presentation" draggable onDragStart={(e) => e.dataTransfer.setData('text/planner-task', t.id)} className="cursor-grab rounded-md border border-border bg-background">
                  <TaskRow task={t} today={today} showPlace={false} />
                </div>
              ))}
            </ul>
            {c.status === 'todo' && <InlineAdd label="New task" icon={<Plus />} onAdd={(title) => addTask({ title, ...home })} />}
          </section>
        );
      })}
    </div>
  );
}
