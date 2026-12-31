import { X } from 'lucide-react';
import type { Entity } from '../core/model/types.ts';
import { fmtDay, plural } from '../lib/format.ts';
import { useToday } from '../lib/today.ts';
import { applyShift } from '../state/actions.ts';
import { resolveConflict, useItems, usePlanner } from '../state/planner.ts';
import { dismiss, setUi, useUi } from '../state/ui.ts';
import { Badge, Button, Modal, Notice } from './ui.tsx';

export function ConfirmDialog() {
  const confirm = useUi((s) => s.confirm);
  const close = () => setUi({ confirm: null });
  return (
    <Modal
      open={!!confirm} onClose={close} title={confirm?.title}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="danger" onClick={() => { close(); confirm?.run(); }}>{confirm?.action}</Button>
        </>
      }
    >
      <p className="text-muted">{confirm?.body}</p>
    </Modal>
  );
}

export function ShiftDialog() {
  const shift = useUi((s) => s.shift);
  const { task } = useItems();
  const today = useToday();
  const close = () => setUi({ shift: null });
  return (
    <Modal
      open={!!shift} onClose={close} title="Move the tasks that follow?"
      footer={
        <>
          <Button onClick={close}>Leave them</Button>
          <Button variant="primary" onClick={applyShift}>Move {plural(shift?.shifts.length ?? 0, 'task')}</Button>
        </>
      }
    >
      <p className="text-muted">These wait for “{shift?.title}” but would now start before it finishes. Deadlines stay where they are.</p>
      <ul className="mt-4 flex flex-col gap-1.5">
        {shift?.shifts.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-tint px-4 py-3">
            <span>{task[s.id]?.title}</span>
            <span className="flex items-center gap-2 text-muted">
              {fmtDay(s.from, today)} → <strong className="text-foreground">{fmtDay(s.to, today)}</strong>
              {s.passesDue && <Badge tone="danger">After its deadline</Badge>}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

const nameOf = (e: Entity | null) => (e ? ('title' in e ? e.title : e.name) : null);

/** Shown when the same record was changed on two devices. Neither version is thrown away without asking. */
export function Conflicts() {
  const conflicts = usePlanner((s) => s.sync.conflicts);
  const c = conflicts[0];
  if (!c) return null;
  return (
    <Notice tone="warning" className="relative z-10 mx-(--edge) mb-4" title={`“${nameOf(c.theirs) ?? nameOf(c.mine)}” was also changed on another device`}>
      <p>{c.theirs ? 'You are seeing the other device’s version.' : 'The other device deleted it.'}{c.mine ? '' : ' You deleted it here.'}{conflicts.length > 1 && ` ${plural(conflicts.length - 1, 'more change')} to check after this.`}</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={() => resolveConflict(0, 'theirs')}>Keep that version</Button>
        <Button size="sm" onClick={() => resolveConflict(0, 'mine')}>Use mine instead</Button>
      </div>
    </Notice>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[700] max-[899px]:bottom-[calc(6.25rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div key={t.id} role={t.tone === 'danger' ? 'alert' : undefined} className="glass-smoke on-art pointer-events-auto flex max-w-lg items-center gap-2 rounded-lg p-1.5 pl-5 text-sm">
          <span className="min-w-0">{t.text}</span>
          {t.action && <button type="button" className="h-9 rounded-md bg-tint px-3.5 pointer-coarse:h-11 font-medium transition-colors hover:bg-tint-strong" onClick={() => { dismiss(t.id); t.action!.run(); }}>{t.action.label}</button>}
          <button type="button" aria-label="Dismiss" className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-tint pointer-coarse:size-11" onClick={() => dismiss(t.id)}><X className="size-4" /></button>
        </div>
      ))}
    </div>
  );
}
