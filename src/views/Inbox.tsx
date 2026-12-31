import { Inbox as InboxIcon } from 'lucide-react';
import { useState } from 'react';
import { TaskRow } from '../components/bits.tsx';
import { Button, Card, EmptyState, Input, PageHeader, Select } from '../components/ui.tsx';
import { inInbox } from '../core/plan/today.ts';
import { parseQuickAdd } from '../core/plan/quickAdd.ts';
import { useToday } from '../lib/today.ts';
import { addTask, editTask, tomorrow } from '../state/actions.ts';
import { useItems } from '../state/planner.ts';
import { sorted } from '../state/selectors.ts';

/** Quick capture. Giving a task a day, project or area moves it out. */
export default function Inbox() {
  const { task, project, area } = useItems();
  const today = useToday();
  const [text, setText] = useState('');
  const tasks = sorted(task).filter(inInbox).reverse();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-3 sm:p-5">
      <PageHeader title="Inbox">Write things down now and decide later.</PageHeader>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const r = parseQuickAdd(text, { today, projects: Object.values(project), areas: Object.values(area) });
          if (!r.title) return;
          const t = addTask({ ...r, areaId: r.projectId ? null : r.areaId }, r.when || r.due || r.projectId || r.areaId ? `Added "${r.title}"` : undefined);
          if (t) setText('');
        }}
      >
        <Input aria-label="Add to inbox" placeholder="What is on your mind?" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="primary">Add</Button>
      </form>
      <Card bodyClass="px-2! sm:px-2!">
        {tasks.length ? (
          <ul>
            {tasks.map((t) => (
              <TaskRow
                key={t.id} task={t} today={today}
                after={
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => editTask(t.id, { when: today }, 'Planned for today')}>Today</Button>
                    <Button size="sm" variant="ghost" className="max-sm:hidden" onClick={() => editTask(t.id, { when: tomorrow() }, 'Planned for tomorrow')}>Tomorrow</Button>
                    <Select aria-label={`File ${t.title}`} className="h-7 w-24 text-xs" value="" onChange={(e) => editTask(t.id, e.target.value === 's' ? { someday: true } : e.target.value.startsWith('p:') ? { projectId: e.target.value.slice(2) } : { areaId: e.target.value.slice(2) }, 'Filed')}>
                      <option value="" disabled>File in…</option>
                      <optgroup label="Projects">{sorted(project).filter((p) => p.status !== 'done').map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup>
                      <optgroup label="Areas">{sorted(area).map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}</optgroup>
                    </Select>
                  </span>
                }
              />
            ))}
          </ul>
        ) : (
          <EmptyState title="Your inbox is empty" icon={<InboxIcon />}>Everything has a place or a day.</EmptyState>
        )}
      </Card>
    </div>
  );
}
