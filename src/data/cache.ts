import { del, get, update } from 'idb-keyval';
import { adoptEdits, emptySync, keyOf, type Pending, type SyncState } from '../core/sync/sync.ts';

type Edits = Record<string, Pending>;
interface Saved {
  version: number;
  state: SyncState;
  /** Unsent edits per browser tab, so one tab saving cannot drop another's. */
  edits: Record<string, Edits>;
}

const VERSION = 1;
const TAB = crypto.randomUUID();
const key = (userId: string) => `planner:${userId}`;

/**
 * The full copy takes a moment to write, and closing the app stops it. So each edit is also noted here at once,
 * and the note is removed when a full copy that includes it is safe.
 */
const noteKey = (userId: string, tab = '') => `planner.note:${userId}:${tab}`;
const notesOf = (userId: string) => Object.keys(localStorage).filter((k) => k.startsWith(noteKey(userId)));
let noted: Edits = {};
let notedFor = '';

export function noteEdits(userId: string, edits: Pending[]) {
  noted = { ...(notedFor === userId ? noted : {}), ...Object.fromEntries(edits.map((e) => [keyOf(e), e])) };
  notedFor = userId;
  try {
    localStorage.setItem(noteKey(userId, TAB), JSON.stringify(Object.values(noted)));
  } catch {
    // Too much for a note, such as a very large import. The full copy is already being written.
  }
}

/** This person's copy, including edits left by tabs that closed before sending them. This tab takes those over. */
export async function loadCache(userId: string): Promise<SyncState | null> {
  const saved = await get<Saved>(key(userId));
  const notes = notesOf(userId).map((k) => [k, localStorage.getItem(k) ?? '[]'] as const);
  const usable = saved?.version === VERSION;
  if (!usable && !notes.length) return null;
  const kept = [...(usable ? Object.values(saved.edits).flatMap((e) => Object.values(e)) : []), ...notes.flatMap(([, text]) => JSON.parse(text) as Pending[])];
  const state = adoptEdits(usable ? saved.state : emptySync(), kept);
  void write(userId, state, true).then(() => notes.forEach(([k, text]) => localStorage.getItem(k) === text && localStorage.removeItem(k)), () => {});
  return state;
}

export async function saveCache(userId: string, state: SyncState) {
  const included = noted;
  await write(userId, state, false);
  if (noted !== included || notedFor !== userId) return;
  noted = {};
  localStorage.removeItem(noteKey(userId, TAB));
}

const write = (userId: string, state: SyncState, adopt: boolean) =>
  update<Saved>(key(userId), (old) => ({
    version: VERSION,
    state: { ...state, pending: {} },
    edits: { ...(adopt || old?.version !== VERSION ? {} : old.edits), [TAB]: state.pending },
  }));

export async function clearCache(userId: string) {
  noted = {};
  notesOf(userId).forEach((k) => localStorage.removeItem(k));
  await del(key(userId));
}
