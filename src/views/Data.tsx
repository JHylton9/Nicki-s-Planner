import { CalendarPlus, Download, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { AutoText, Dot } from '../components/bits.tsx';
import { ColourPicker } from '../components/DetailPanel.tsx';
import { Badge, Button, Card, Checkbox, EmptyState, Field, IconButton, InfoTip, Modal, Notice, PageHeader, Select, Spinner } from '../components/ui.tsx';
import { AREA_COLOURS } from '../config/colours.ts';
import { exportIcs } from '../core/calendar/export.ts';
import { parseIcs, type ParsedFile } from '../core/calendar/parse.ts';
import { planImport, planTodos } from '../core/calendar/planImport.ts';
import { put, type Calendar, type Change } from '../core/model/types.ts';
import { planRestore, writeBackup } from '../core/sync/backup.ts';
import { newId, systemNow } from '../core/util/clock.ts';
import { cx, fmtDate, plural } from '../lib/format.ts';
import { todayNow } from '../lib/today.ts';
import { unzipCalendars } from '../lib/zip.ts';
import { edit, removeCalendar } from '../state/actions.ts';
import { commit, useItems } from '../state/planner.ts';
import { sorted } from '../state/selectors.ts';
import { select, toast } from '../state/ui.ts';

interface Loaded {
  id: string;
  file: string;
  parsed: ParsedFile;
}

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function Data() {
  const items = useItems();
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const calendars = sorted(items.calendar);

  const read = async (files: File[]) => {
    setBusy(true);
    setProblems([]);
    const good: Loaded[] = [];
    const bad: string[] = [];
    for (const f of files) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const inside = bytes[0] === 0x50 && bytes[1] === 0x4b ? await unzipCalendars(bytes) : [{ name: f.name, text: new TextDecoder().decode(bytes) }];
        if (!inside.length) bad.push(`${f.name}: there are no calendars in this zip file.`);
        for (const { name, text } of inside) good.push({ id: newId(), file: name, parsed: parseIcs(text) });
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof Error ? e.message : 'it could not be read.'}`);
      }
    }
    setLoaded((l) => [...l, ...good]);
    setProblems(bad);
    setBusy(false);
  };

  const today = todayNow();
  return (
    <div className="page">
      <PageHeader title="Calendars and data">Bring calendars in, take your plans out, and keep a backup.</PageHeader>

      <div className="grid items-start gap-3 @4xl/main:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="flex min-w-0 flex-col gap-3">
      <Card title="Import a calendar" actions={<InfoTip label="Where to get the file" text="Google: Settings, Import and export, Export. Outlook on the web: Settings, Shared calendars, publish, then open the ICS link. Apple: File, Export." />}>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void read([...e.dataTransfer.files]); }}
          className={cx('flex min-h-72 flex-col items-start justify-between gap-6 rounded-lg bg-tint p-5 transition-colors sm:p-6', over && 'bg-tint-strong outline-2 outline-focus')}
        >
          <p className="max-w-[16ch] text-[clamp(1.75rem,1.4rem+1.2vw,2.5rem)] leading-[1.05] font-medium tracking-[-0.035em]">Drop a calendar file here</p>
          <div className="flex w-full flex-wrap items-end justify-between gap-4">
            <Button variant="primary" icon={<Upload className="size-[18px]" />} onClick={() => picker.current?.click()}>Choose a file</Button>
            <p className="max-w-xs text-sm text-muted">.ics, or the .zip that Google gives you. You see every change before it is saved, and nothing is ever deleted.</p>
          </div>
          <input ref={picker} type="file" accept=".ics,.zip,text/calendar" multiple hidden aria-label="Calendar files" onChange={(e) => { void read([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        {busy && <Spinner className="mt-3" label="Reading…" />}
        {problems.map((p) => <Notice key={p} tone="danger" className="mt-3">{p}</Notice>)}
      </Card>
      {loaded.map((l) => <Preview key={l.id} loaded={l} onClose={() => setLoaded((all) => all.filter((x) => x.id !== l.id))} />)}

      <Card title="Your calendars">
        {calendars.length ? <ul className="flex flex-col divide-y divide-border">{calendars.map((c) => <CalendarRow key={c.id} c={c} />)}</ul> : <EmptyState title="No calendars yet" icon={<CalendarPlus />}>Import one above, or add an event to start your own.</EmptyState>}
      </Card>

      </div>
      <Card title="Take your plans out">
        <div className="grid gap-3">
          <Action title="Calendar file" body="Your own events, plus tasks that have a day. Opens in Google, Outlook and Apple." button={
            <Button icon={<Download className="size-[18px]" />} onClick={() => {
              const mine = Object.values(items.event).filter((e) => items.calendar[e.calendarId]?.source !== 'import');
              download(`planner-${today}.ics`, exportIcs(mine, Object.values(items.task).filter((t) => t.status !== 'done' && !t.someday), systemNow()), 'text/calendar');
            }}>Export calendar</Button>} />
          <Action title="Full backup" body="Everything in the planner, in one file that you can restore here." button={
            <span className="flex flex-wrap gap-2">
              <Button icon={<Download className="size-[18px]" />} onClick={() => download(`planner-backup-${today}.json`, writeBackup(items, systemNow()), 'application/json')}>Save a backup</Button>
              <Restore />
            </span>} />
        </div>
      </Card>
      </div>
    </div>
  );
}

const Action = ({ title, body, button }: { title: string; body: string; button: ReactNode }) => (
  <div className="flex flex-col items-start gap-2 rounded-lg bg-tint p-5">
    <h3 className="font-medium">{title}</h3>
    <p className="flex-1 pb-3 text-muted">{body}</p>
    {button}
  </div>
);

function CalendarRow({ c }: { c: Calendar }) {
  const items = useItems();
  const [colours, setColours] = useState(false);
  const events = useMemo(() => Object.values(items.event).filter((e) => e.calendarId === c.id), [items.event, c.id]);
  const missing = events.filter((e) => e.missing);
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={`Change colour of ${c.name}`} aria-expanded={colours} onClick={() => setColours(!colours)} className="grid size-11 place-items-center rounded-md transition-colors hover:bg-tint"><Dot colour={c.colour} className="size-6" /></button>
        <AutoText label="Calendar name" required value={c.name} onSave={(name) => edit.calendar(c, { name })} className="max-w-60 font-medium" />
        <Select aria-label={`Area for ${c.name}`} value={c.areaId ?? ''} onChange={(e) => edit.calendar(c, { areaId: e.target.value || null })}>
          <option value="">No area</option>
          {sorted(items.area).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
        <span className="flex-1 text-sm text-muted">{plural(events.length, 'event')}{c.lastImport && ` · imported ${fmtDate(c.lastImport.at.slice(0, 10))}`}</span>
        <IconButton label={`Delete ${c.name}`} onClick={() => removeCalendar(c)}><Trash2 /></IconButton>
      </div>
      {colours && <ColourPicker value={c.colour} onChange={(colour) => { edit.calendar(c, { colour }); setColours(false); }} />}
      {missing.length > 0 && (
        <details>
          <summary className="cursor-pointer text-warning">{plural(missing.length, 'event')} no longer in the calendar file</summary>
          <ul className="mt-1 flex flex-col pl-4">{missing.slice(0, 100).map((e) => <li key={e.id}><button type="button" className="py-0.5 text-left hover:underline" onClick={() => select({ kind: 'event', id: e.id })}>{e.title} <span className="text-sm text-muted">{fmtDate(e.start.slice(0, 10))}</span></button></li>)}</ul>
        </details>
      )}
    </li>
  );
}

function Preview({ loaded: { file, parsed }, onClose }: { loaded: Loaded; onClose: () => void }) {
  const items = useItems();
  const imported = sorted(items.calendar).filter((c) => c.source === 'import');
  const name = (parsed.name ?? file.replace(/\.ics$/i, '')).slice(0, 300) || 'Imported calendar';
  const [target, setTarget] = useState(() => imported.find((c) => c.name === name || c.lastImport?.file === file)?.id ?? '');
  const [freshId] = useState(newId);
  const [withTodos, setWithTodos] = useState(true);
  const calendarId = target || freshId;
  const plan = useMemo(() => planImport(Object.values(items.event), calendarId, parsed.events), [items.event, calendarId, parsed]);
  const todos = useMemo(() => planTodos(items.task, parsed.todos, items.calendar[calendarId]?.areaId ?? null, systemNow()), [items, calendarId, parsed]);
  const rejected = [...parsed.rejected, ...plan.rejected, ...todos.rejected];
  const count = plan.added.length + plan.changed.length + plan.missing.length + (withTodos ? todos.added.length : 0);

  const save = () => {
    const at = new Date(systemNow()).toISOString();
    const known = items.calendar[calendarId];
    const calendar: Calendar = known
      ? { ...known, lastImport: { at, file: file.slice(0, 300) } }
      : { id: calendarId, name, colour: AREA_COLOURS[Object.keys(items.calendar).length % AREA_COLOURS.length], areaId: null, source: 'import', lastImport: { at, file: file.slice(0, 300) }, order: systemNow() };
    const changes: Change[] = [
      put('calendar', calendar), ...plan.added.map((e) => put('event', e)), ...plan.changed.map((c) => put('event', c.after)), ...plan.missing.map((e) => put('event', e)),
      ...(withTodos ? todos.added.map((t) => put('task', t)) : []),
    ];
    if (commit(changes, `Imported ${plural(count, 'change')} into "${calendar.name}"`)) onClose();
  };

  return (
    <Card
      eyebrow={file} title={`Check before saving: ${name}`}
      actions={<><Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button><Button size="sm" variant="primary" disabled={!count} onClick={save}>{count ? `Save ${plural(count, 'change')}` : 'Nothing to save'}</Button></>}
    >
      <div className="flex flex-col gap-3">
        <Field label="Save into" className="max-w-sm">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">New calendar: {name}</option>
            {imported.map((c) => <option key={c.id} value={c.id}>Update: {c.name}</option>)}
          </Select>
        </Field>
        <div className="flex flex-col gap-1">
          <Group label="New" tone="success" rows={plan.added.map((e) => ({ key: e.id, title: e.title, hint: fmtDate(e.start.slice(0, 10)) }))} />
          <Group label="Changed" tone="info" rows={plan.changed.map((c) => ({ key: c.after.id, title: c.after.title, hint: c.fields.length ? `New ${c.fields.join(', ')}` : 'Back in the file' }))} />
          <Group label="No longer in the file" tone="warning" note="Kept and marked, so you can decide." rows={plan.missing.map((e) => ({ key: e.id, title: e.title, hint: fmtDate(e.start.slice(0, 10)) }))} />
          <Group label="Could not be read" tone="danger" note="Skipped. Everything else still comes in." rows={rejected.map((r, i) => ({ key: String(i), title: r.title, hint: r.reason }))} />
          <p className="text-sm text-muted">{plural(plan.unchanged, 'event')} already up to date.{todos.already > 0 && ` ${plural(todos.already, 'to-do')} already here, left as they are.`}{parsed.own > 0 && ` ${plural(parsed.own, 'task')} from this planner skipped.`}</p>
        </div>
        {todos.added.length > 0 && <Checkbox checked={withTodos} onChange={setWithTodos} label={`Also add ${plural(todos.added.length, 'to-do')} as tasks`} />}
        {parsed.warnings.map((w) => <Notice key={w} tone="warning">{w}</Notice>)}
      </div>
    </Card>
  );
}

function Group({ label, tone, note, rows }: { label: string; tone: 'success' | 'info' | 'warning' | 'danger'; note?: string; rows: Array<{ key: string; title: string; hint: string }> }) {
  if (!rows.length) return null;
  return (
    <details className="rounded-md bg-tint px-4 py-3">
      <summary className="cursor-pointer"><Badge tone={tone} className="mr-1.5"><span>{rows.length.toLocaleString()}</span></Badge>{label}{note && <span className="text-muted"> · {note}</span>}</summary>
      <ul className="mt-2 max-h-56 overflow-y-auto">
        {rows.slice(0, 200).map((r) => <li key={r.key} className="flex justify-between gap-3 py-0.5"><span className="min-w-0 truncate">{r.title}</span><span className="shrink-0 text-sm text-muted">{r.hint}</span></li>)}
        {rows.length > 200 && <li className="py-0.5 text-muted">and {(rows.length - 200).toLocaleString()} more</li>}
      </ul>
    </details>
  );
}

function Restore() {
  const items = useItems();
  const picker = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<ReturnType<typeof planRestore> | null>(null);
  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPlan(planRestore(await f.text(), items));
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'This file could not be read.', tone: 'danger' });
    }
  };
  return (
    <>
      <Button onClick={() => picker.current?.click()}>Restore</Button>
      <input ref={picker} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      <Modal
        open={!!plan} onClose={() => setPlan(null)} title="Restore this backup?"
        footer={<><Button onClick={() => setPlan(null)}>Cancel</Button><Button variant="primary" disabled={!plan?.changes.length} onClick={() => { commit(plan!.changes, `Restored ${plural(plan!.changes.length, 'record')}`); setPlan(null); }}>Restore</Button></>}
      >
        <p>{plan?.changes.length ? `This adds ${plural(plan.added, 'record')} and puts back an earlier version of ${plan.changed.toLocaleString()}. Anything newer that is not in the backup is kept.` : 'Everything in this backup is already here.'}</p>
        {!!plan?.rejected && <Notice tone="warning" className="mt-3">{plural(plan.rejected, 'damaged record')} will be skipped.</Notice>}
      </Modal>
    </>
  );
}
