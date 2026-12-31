import { create } from 'zustand';
import { checkChange, type Change } from '../core/model/types.ts';
import { applyLocal, applyPull, applyPushResults, emptySync, inverse, nextBatch, type SyncState } from '../core/sync/sync.ts';
import { ApiError, logout, pull, push, type User } from '../data/api.ts';
import { clearCache, loadCache, saveCache } from '../data/cache.ts';
import { toast } from './ui.ts';

type Status = 'loading' | 'ready' | 'signedOut' | 'unconfigured' | 'unreachable';
interface PlannerStore {
  status: Status;
  /** Server settings that still need values. */
  missing: string[];
  user: User | null;
  sync: SyncState;
  link: 'ok' | 'offline' | 'refused';
}

export const usePlanner = create<PlannerStore>(() => ({ status: 'loading', missing: [], user: null, sync: emptySync(), link: 'ok' }));
const { getState: get, setState: set } = usePlanner;

export const useItems = () => usePlanner((s) => s.sync.items);
export const items = () => get().sync.items;

const USER_KEY = 'planner.user';
const POLL_MS = 60_000;
const SAVE_DELAY_MS = 400;

/** Shows this device's copy straight away, then catches up with the server. */
export async function boot() {
  const known = localStorage.getItem(USER_KEY);
  if (known) {
    const user = JSON.parse(known) as User;
    const cached = await loadCache(user.id).catch(() => null);
    if (cached) {
      set({ user, sync: cached, status: 'ready' });
      void saveCache(user.id, cached, true);
    }
  }
  await refresh();
  setInterval(() => document.visibilityState === 'visible' && void refresh(), POLL_MS);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? void refresh() : void persist()));
  window.addEventListener('online', () => void refresh());
}

let running: Promise<void> | null = null;
let again = false;

/** Sends waiting edits, then fetches what changed elsewhere. Only one run at a time. */
export function refresh(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = exchange()
    .catch(onProblem)
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        void refresh();
      }
    });
  return running;
}

async function exchange() {
  // Edits belong to the person who made them, so confirm who is signed in before sending any.
  if (get().user) await sendEdits();
  for (let more = true; more; ) {
    const page = await pull(get().sync.rev);
    if (page.user.id !== get().user?.id) {
      const hadUser = !!get().user;
      const cached = await loadCache(page.user.id).catch(() => null);
      set({ user: page.user, sync: cached ?? emptySync() });
      localStorage.setItem(USER_KEY, JSON.stringify(page.user));
      if (hadUser || cached) continue;
    }
    more = page.more;
    set((s) => ({ sync: applyPull(s.sync, page) }));
  }
  set({ status: 'ready', link: 'ok' });
  await persist();
  await sendEdits();
}

async function sendEdits() {
  for (let batch = nextBatch(get().sync); batch.length; batch = nextBatch(get().sync)) {
    const { results } = await push(batch);
    set((s) => ({ sync: applyPushResults(s.sync, batch, results), link: 'ok' }));
    await persist();
  }
}

function onProblem(e: unknown) {
  if (e instanceof ApiError && e.status === 401) return set({ status: 'signedOut' });
  if (e instanceof ApiError && e.status === 503) return set({ status: 'unconfigured', missing: e.missing });
  const link = e instanceof ApiError && e.status < 500 ? 'refused' : 'offline';
  set((s) => ({ link, status: s.status === 'loading' ? 'unreachable' : s.status }));
}

const persist = async () => {
  const { user, sync } = get();
  // A full or blocked browser store must not stop the planner; the server still has everything sent.
  if (user) await saveCache(user.id, sync).catch(() => {});
};

let timer: ReturnType<typeof setTimeout> | undefined;
const undoStack: Array<{ changes: Change[]; label: string }> = [];

function apply(changes: Change[]) {
  set((s) => ({ sync: applyLocal(s.sync, changes) }));
  void persist();
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), SAVE_DELAY_MS);
}

/** The one way to change planner data. With a label, it also offers Undo. */
export function commit(changes: Change[], label?: string): boolean {
  if (!changes.length) return true;
  const problem = changes.map(checkChange).find(Boolean);
  if (problem) {
    toast({ text: `Not saved: ${problem}.`, tone: 'danger' });
    return false;
  }
  const entry = { changes: inverse(get().sync, changes), label: label ?? '' };
  undoStack.push(entry);
  if (undoStack.length > 50) undoStack.shift();
  apply(changes);
  if (label) toast({ text: label, action: { label: 'Undo', run: () => undo(entry) } });
  return true;
}

export function undo(entry = undoStack.at(-1)) {
  const i = entry ? undoStack.lastIndexOf(entry) : -1;
  if (i < 0) return;
  const [e] = undoStack.splice(i, 1);
  apply(e.changes);
  toast({ text: e.label ? `Undone: ${e.label}` : 'Undone' });
}

export function resolveConflict(index: number, keep: 'mine' | 'theirs') {
  const c = get().sync.conflicts[index];
  if (!c) return;
  set((s) => ({ sync: { ...s.sync, conflicts: s.sync.conflicts.filter((x) => x !== c) } }));
  if (keep === 'mine') apply([{ kind: c.kind, id: c.id, data: c.mine } as Change]);
  else void persist();
}

/** Returns how many edits are still unsent; signs out only when there are none, or when forced. */
export async function signOut(force = false): Promise<number> {
  await refresh();
  const { user, sync } = get();
  const waiting = Object.keys(sync.pending).length;
  if (waiting && !force) return waiting;
  await logout();
  if (user) await clearCache(user.id);
  localStorage.removeItem(USER_KEY);
  undoStack.length = 0;
  set({ status: 'signedOut', user: null, sync: emptySync() });
  return 0;
}
