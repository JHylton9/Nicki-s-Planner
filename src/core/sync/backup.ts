import { checkChange, KINDS, SCHEMA_VERSION, type Change, type Items } from '../model/types.ts';

const APP = 'nickis-planner';

export const writeBackup = (items: Items, now: number) => JSON.stringify({ app: APP, schema: SCHEMA_VERSION, savedAt: new Date(now).toISOString(), items }, null, 1);

const sortKeys = (_: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const same = (a: unknown, b: unknown) => JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);

/** What restoring a backup would add or change. It never deletes. */
export function planRestore(text: string, current: Items): { changes: Change[]; added: number; changed: number; rejected: number } {
  let file: { app?: unknown; schema?: unknown; items?: Record<string, Record<string, unknown>> } | null = null;
  try {
    file = JSON.parse(text);
  } catch {
    // Handled with every other kind of wrong file below.
  }
  if (file?.app !== APP || typeof file.items !== 'object' || !file.items) throw new Error('This is not a backup from this planner.');
  if (Number(file.schema) > SCHEMA_VERSION) throw new Error('This backup was made by a newer version of the planner. Reload the page, then try again.');
  const out = { changes: [] as Change[], added: 0, changed: 0, rejected: 0 };
  for (const kind of KINDS) {
    for (const [id, data] of Object.entries(file.items[kind] ?? {})) {
      const change = { kind, id, data } as Change;
      const before = current[kind][id];
      if (!data || checkChange(change)) out.rejected++;
      else if (!before || !same(before, data)) {
        out.changes.push(change);
        out[before ? 'changed' : 'added']++;
      }
    }
  }
  return out;
}
