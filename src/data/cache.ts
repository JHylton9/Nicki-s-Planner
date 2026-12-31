import { del, get, update } from 'idb-keyval';
import type { Pending, SyncState } from '../core/sync/sync.ts';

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

export async function loadCache(userId: string): Promise<SyncState | null> {
  const saved = await get<Saved>(key(userId));
  if (saved?.version !== VERSION) return null;
  return { ...saved.state, pending: Object.assign({}, ...Object.values(saved.edits)) as Edits };
}

/** `adopt` takes over edits left by tabs that closed before sending them. Used once, at start-up. */
export const saveCache = (userId: string, state: SyncState, adopt = false) =>
  update<Saved>(key(userId), (old) => ({
    version: VERSION,
    state: { ...state, pending: {} },
    edits: { ...(adopt || old?.version !== VERSION ? {} : old.edits), [TAB]: state.pending },
  }));

export const clearCache = (userId: string) => del(key(userId));
