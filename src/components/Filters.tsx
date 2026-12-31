import { X } from 'lucide-react';
import { cx } from '../lib/format.ts';
import { usePlanner } from '../state/planner.ts';
import { sorted } from '../state/selectors.ts';
import { setUi, useUi } from '../state/ui.ts';
import { Dot } from './bits.tsx';
import { IconButton, Select } from './ui.tsx';

/** One choice of area and project, shared by Today, Calendar and Timeline. */
export function Filters() {
  const { area, project } = usePlanner((s) => s.sync.items);
  const { areaId, projectId } = useUi();
  const areas = sorted(area);
  const projects = sorted(project).filter((p) => p.status !== 'done' && (!areaId || p.areaId === areaId));
  if (!areas.length && !Object.keys(project).length) return null;
  const pill = (on: boolean) => cx('flex h-10 shrink-0 pointer-coarse:h-11 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors', on ? 'bg-accent text-accent-foreground' : 'bg-tint hover:bg-tint-strong');
  return (
    <div role="group" aria-label="Filter" className="-mx-(--edge) flex min-w-0 shrink-0 items-center gap-1.5 overflow-x-auto px-(--edge) py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {areas.length > 0 && <button type="button" aria-pressed={!areaId} className={pill(!areaId)} onClick={() => setUi({ areaId: null, projectId: null })}>All areas</button>}
      {areas.map((a) => (
        <button key={a.id} type="button" aria-pressed={areaId === a.id} className={pill(areaId === a.id)} onClick={() => setUi({ areaId: areaId === a.id ? null : a.id, projectId: null })}>
          <Dot colour={a.colour} />{a.name}
        </button>
      ))}
      {projects.length > 0 && (
        <Select aria-label="Project" className="h-10! max-w-52 shrink-0 text-sm font-medium pointer-coarse:h-11! pointer-coarse:text-base" value={projectId ?? ''} onChange={(e) => setUi({ projectId: e.target.value || null })}>
          <option value="">All projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      )}
      {projectId && <IconButton label="Clear project" onClick={() => setUi({ projectId: null })}><X /></IconButton>}
    </div>
  );
}
