import { create } from 'zustand';
import { checkChange, type Change } from '../core/model/types.ts';
import { applyLocal, applyPull, applyPushResults, emptySync, inverse, keyOf, nextBatch, type SyncState } from '../core/sync/sync.ts';
import { inWords } from '../core/util/words.ts';
import { errorCode, pull, push, watchConnection, watchHead, type Head, type User } from '../data/api.ts';
import { clearCache, loadCache, noteEdits, saveCache } from '../data/cache.ts';
import { forgetProfile } from './profile.ts';
import { toast } from './ui.ts';

interface PlannerStore {
  status: 'loading' | 'ready' | 'signedOut' | 'unreachable';
  user: User | null;
  /** False until a recovery code has been made. */
  recovery: boolean;
  sync: SyncState;
  online: boolean;
  /** Why the last save was turned down, if it was. */
  refused: 'full' | 'refused' | null;
}

export const usePlanner = create<PlannerStore>(() => ({ status: 'loading', user: null, recovery: true, sync: emptySync(), online: true, refused: null }));
const { getState: get, setState: set } = usePlanner;

export const useItems = () => usePlanner((s) => s.sync.items);
export const items = () => get().sync.items;

const USER_KEY = 'planner.user';
const SAVE_DELAY_MS = 400;
/** A shorter gap is not worth alarming anyone about. */
const OFFLINE_AFTER_MS = 2000;
const UNREACHABLE_AFTER_MS = 12_000;

/** Shows this device's copy straight away, before anything is heard from the server. */
export async function boot() {
  const known = localStorage.getItem(USER_KEY);
  if (known) {
    const user = JSON.parse(known) as User;
    const cached = await loadCache(user.id).catch(() => null);
    if (cached && get().status === 'loading' && !get().user) set({ user, sync: cached, status: 'ready' });
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void persist());
}

export function watchNetwork(): () => void {
  let connected = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    if (connected && navigator.onLine) {
      if (!get().online) set({ online: true });
      void refresh();
    } else if (!navigator.onLine) set({ online: false });
    else timer = setTimeout(() => set({ online: false }), OFFLINE_AFTER_MS);
  };
  const stop = watchConnection((now) => {
    if (now === connected) return;
    connected = now;
    settle();
  });
  window.addEventListener('online', settle);
  window.addEventListener('offline', settle);
  settle();
  const giveUp = setTimeout(() => get().status === 'loading' && set({ status: 'unreachable' }), UNREACHABLE_AFTER_MS);
  return () => {
    stop();
    clearTimeout(timer);
    clearTimeout(giveUp);
    window.removeEventListener('online', settle);
    window.removeEventListener('offline', settle);
  };
}

/** The newest state the server has announced. Nothing is sent or fetched before the first one. */
let head: Head | null = null;

/** Follows the server for as long as someone is signed in. */
export function startSync(): () => void {
  if (get().status !== 'ready') set({ status: 'loading' });
  const stop = watchHead((h) => {
    head = h;
    void refresh();
  });
  return () => {
    stop();
    head = null;
  };
}
/** The session is over. This device's copy stays, so unsent edits survive until the same person returns. */
export const sessionEnded = () => {
  forgetProfile();
  set({ status: 'signedOut' });
};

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
  if (!head || !navigator.onLine) return;
  const { user } = head;
  // Edits belong to the person who made them, so load the right person's copy before sending any.
  if (user.id !== get().user?.id) {
    const cached = await loadCache(user.id).catch(() => null);
    if (!head) return;
    set({ status: 'loading', user, sync: cached ?? emptySync() });
  }
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  set({ user, recovery: head.recovery });
  await sendEdits();
  for (let more = true; more && head && head.rev > get().sync.rev; ) {
    const page = await pull(get().sync.rev);
    if (page.userId !== get().user?.id) return;
    more = page.more;
    set((s) => ({ sync: applyPull(s.sync, page) }));
  }
  set({ status: 'ready', refused: null });
  await persist();
  // Anything edited while the pages were arriving.
  await sendEdits();
}

async function sendEdits() {
  const owner = get().user?.id;
  for (let batch = nextBatch(get().sync); batch.length; batch = nextBatch(get().sync)) {
    const results = await push(batch);
    if (get().user?.id !== owner) return;
    set((s) => ({ sync: applyPushResults(s.sync, batch, results), refused: null }));
    await persist();
  }
}

function onProblem(e: unknown) {
  const code = errorCode(e);
  // The session watcher notices this too and shows the sign-in screen.
  if (code === 'signed_out') return;
  set((s) => ({ refused: code === 'storage_full' ? 'full' : 'refused', status: s.status === 'loading' ? 'unreachable' : s.status }));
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
  const { user, sync } = get();
  if (user) noteEdits(user.id, changes.map((c) => sync.pending[keyOf(c)]));
  void persist();
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), SAVE_DELAY_MS);
}

/** The one way to change planner data. With a label, it also offers Undo. */
export function commit(changes: Change[], label?: string): boolean {
  if (!changes.length) return true;
  const problem = changes.map(checkChange).find(Boolean);
  if (problem) {
    toast({ text: `Not saved. ${inWords(problem)}`, tone: 'danger' });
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
export async function signOut(endSession: () => Promise<void>, force = false): Promise<number> {
  if (!force) {
    // Offline, a save never finishes, so do not wait for it for long.
    if (unsent()) await Promise.race([refresh(), new Promise((r) => setTimeout(r, 6000))]);
    if (unsent()) return unsent();
  }
  await endSession();
  await forget();
  return 0;
}
const unsent = () => Object.keys(get().sync.pending).length;

/** Removes this person's copy from this device. */
export async function forget() {
  const { user } = get();
  head = null;
  localStorage.removeItem(USER_KEY);
  forgetProfile();
  undoStack.length = 0;
  // Whoever signs in next starts at Today, not on the page this person left.
  history.replaceState(null, '', '/');
  set({ status: 'signedOut', user: null, sync: emptySync(), refused: null });
  if (user) await clearCache(user.id).catch(() => {});
}
