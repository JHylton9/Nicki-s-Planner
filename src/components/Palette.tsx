import { CalendarDays, CheckCircle2, Circle, Folder, Layers, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { VIEWS } from '../app/views.tsx';
import { search } from '../core/plan/search.ts';
import { cx } from '../lib/format.ts';
import { useToday } from '../lib/today.ts';
import { parseQuickAdd } from '../core/plan/quickAdd.ts';
import { addTask } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { select, setUi, useUi } from '../state/ui.ts';
import { Input, Modal } from './ui.tsx';

export function Palette() {
  const open = useUi((s) => s.palette);
  return (
    <Modal open={open} onClose={() => setUi({ palette: false })} title="Search or add">
      <Body />
    </Modal>
  );
}

function Body() {
  const items = useItems();
  const today = useToday();
  const go = useNavigate();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [q]);

  const rows = useMemo(() => {
    const text = q.trim();
    const views = VIEWS.filter((v) => !text || v.label.toLowerCase().includes(text.toLowerCase())).map((v) => ({ key: v.id, label: v.label, hint: 'Screen', icon: <v.icon />, run: () => void go(v.path) }));
    const found = search(items, text).map((h) => ({
      key: `${h.kind}/${h.id}`, label: h.title, hint: { task: 'Task', project: 'Project', area: 'Area', event: 'Event', calendar: 'Calendar' }[h.kind],
      icon: h.kind === 'task' ? (items.task[h.id].status === 'done' ? <CheckCircle2 /> : <Circle />) : h.kind === 'event' ? <CalendarDays /> : h.kind === 'project' ? <Folder /> : <Layers />,
      run: () => select({ kind: h.kind, id: h.id }),
    }));
    const add = text
      ? [{
          key: 'add', label: `Add task “${text}”`, hint: 'New', icon: <Plus />,
          run: () => {
            const r = parseQuickAdd(text, { today, projects: Object.values(items.project), areas: Object.values(items.area) });
            addTask(r, `Added "${r.title}"`);
          },
        }]
      : [];
    return text ? [...found, ...views, ...add] : views;
  }, [q, items, today, go]);

  const run = (i: number) => {
    if (!rows[i]) return;
    setUi({ palette: false });
    rows[i].run();
  };
  return (
    <div className="flex flex-col gap-3 pb-4">
      <Input
        autoFocus className="h-14 px-5 text-lg" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={rows[at] ? `palette-${at}` : undefined} aria-label="Search"
        placeholder="Tasks, projects, events…" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(rows.length, 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            run(at);
          }
        }}
      />
      <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[50dvh] overflow-y-auto">
        {rows.map((r, i) => (
          <li
            key={r.key} id={`palette-${i}`} role="option" aria-selected={i === at} onClick={() => run(i)} onMouseMove={() => setAt(i)}
            ref={(el) => { if (i === at) el?.scrollIntoView({ block: 'nearest' }); }}
            className={cx('flex h-12 cursor-pointer items-center gap-3.5 rounded-md px-4 font-medium [&>svg]:size-[18px] [&>svg]:shrink-0', i === at && 'bg-tint-strong')}
          >
            {r.icon}
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <span className="text-sm font-normal text-muted">{r.hint}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
