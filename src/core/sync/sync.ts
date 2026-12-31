import { emptyItems, KINDS, type Change, type Entity, type Items, type Kind } from '../model/types.ts';

/** An edit waiting to be sent. `base` is the revision it was made on; `seq` tells later edits apart. */
export type Pending = Change & { base: number; seq: number };
export type Row = Change & { rev: number };
export type PushResult = { kind: Kind; id: string; rev: number } & ({ ok: true } | { ok: false; data: Entity | null });
export interface Conflict {
  kind: Kind;
  id: string;
  mine: Entity | null;
  theirs: Entity | null;
}

export interface SyncState {
  items: Items;
  /** The newest server revision this device has seen. */
  rev: number;
  revs: Record<string, number>;
  pending: Record<string, Pending>;
  conflicts: Conflict[];
  seq: number;
}

/** What the server accepts in one request. */
export const MAX_BATCH = 200;
export const MAX_BATCH_CHARS = 900_000;

export const emptySync = (): SyncState => ({ items: emptyItems(), rev: 0, revs: {}, pending: {}, conflicts: [], seq: 0 });

export const keyOf = (c: { kind: Kind; id: string }) => `${c.kind}/${c.id}`;

function write(items: Items, changes: Array<{ kind: Kind; id: string; data: Entity | null }>): Items {
  const next = { ...items } as Record<Kind, Record<string, Entity>>;
  const copied = new Set<Kind>();
  for (const c of changes) {
    if (!copied.has(c.kind)) {
      next[c.kind] = { ...next[c.kind] };
      copied.add(c.kind);
    }
    if (c.data) next[c.kind][c.id] = c.data;
    else delete next[c.kind][c.id];
  }
  return next as unknown as Items;
}

export function applyLocal(s: SyncState, changes: Change[]): SyncState {
  const pending = { ...s.pending };
  let seq = s.seq;
  for (const c of changes) {
    const key = keyOf(c);
    pending[key] = { ...c, base: pending[key]?.base ?? s.revs[key] ?? 0, seq: ++seq };
  }
  return { ...s, items: write(s.items, changes), pending, seq };
}

/** Puts edits that were kept separately back on top, still on the revision they were made on. */
export function adoptEdits(s: SyncState, edits: Pending[]): SyncState {
  if (!edits.length) return s;
  const pending = { ...s.pending };
  let seq = s.seq;
  for (const e of edits) pending[keyOf(e)] = { ...e, seq: ++seq };
  return { ...s, items: write(s.items, edits), pending, seq };
}

/** The changes that would put back what `changes` is about to replace. */
export const inverse = (s: SyncState, changes: Change[]): Change[] =>
  changes.map((c) => ({ kind: c.kind, id: c.id, data: s.items[c.kind][c.id] ?? null }) as Change);

export function applyPull(s: SyncState, { rev, rows }: { rev: number; rows: Row[] }): SyncState {
  // Records with unsent edits wait: pushing them is what reveals a clash.
  const fresh = rows.filter((r) => !s.pending[keyOf(r)]);
  if (!fresh.length) return rev === s.rev ? s : { ...s, rev };
  const revs = { ...s.revs };
  for (const r of fresh) revs[keyOf(r)] = r.rev;
  return { ...s, rev, revs, items: write(s.items, fresh) };
}

export function nextBatch(s: SyncState): Pending[] {
  const batch: Pending[] = [];
  let size = 0;
  for (const p of Object.values(s.pending).sort((a, b) => a.seq - b.seq)) {
    size += JSON.stringify(p).length + 1;
    if (batch.length && (batch.length === MAX_BATCH || size > MAX_BATCH_CHARS)) break;
    batch.push(p);
  }
  return batch;
}

export function applyPushResults(s: SyncState, sent: Pending[], results: PushResult[]): SyncState {
  const pending = { ...s.pending };
  const revs = { ...s.revs };
  const conflicts = [...s.conflicts];
  const theirs: Array<{ kind: Kind; id: string; data: Entity | null }> = [];
  const sentSeq = new Map(sent.map((p) => [keyOf(p), p.seq]));
  for (const r of results) {
    const key = keyOf(r);
    const mine = pending[key];
    revs[key] = r.rev;
    if (r.ok) {
      if (mine?.seq === sentSeq.get(key)) delete pending[key];
      else if (mine) pending[key] = { ...mine, base: r.rev };
    } else {
      if (mine) conflicts.push({ kind: r.kind, id: r.id, mine: mine.data, theirs: r.data });
      delete pending[key];
      theirs.push({ kind: r.kind, id: r.id, data: r.data });
    }
  }
  // Revisions that follow straight on from the last one seen are our own, so they need not be fetched back.
  let rev = s.rev;
  for (const r of results.map((x) => x.rev).sort((a, b) => a - b)) if (r === rev + 1) rev = r;
  return { ...s, rev, pending, revs, conflicts, items: theirs.length ? write(s.items, theirs) : s.items };
}

export const countItems = (items: Items) => KINDS.reduce((n, k) => n + Object.keys(items[k]).length, 0);
