import type { Items, Kind } from '../model/types.ts';

export interface Hit {
  kind: Kind;
  id: string;
  title: string;
}
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Finds records containing every word. Titles beat notes, and finished tasks come last. */
export function search(items: Items, query: string, limit = 20): Hit[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: Array<Hit & { score: number }> = [];
  const look = (kind: Kind, id: string, title: string, more: string, penalty = 0) => {
    const t = plain(title);
    const all = `${t} ${plain(more)}`;
    if (!words.every((w) => all.includes(w))) return;
    const inTitle = words.every((w) => t.includes(w));
    hits.push({ kind, id, title, score: (t.startsWith(words[0]) && inTitle ? 0 : inTitle ? 1 : 2) + penalty });
  };
  for (const a of Object.values(items.area)) look('area', a.id, a.name, '');
  for (const p of Object.values(items.project)) look('project', p.id, p.name, p.notes, p.status === 'done' ? 5 : 0);
  for (const t of Object.values(items.task)) look('task', t.id, t.title, t.notes, t.status === 'done' ? 5 : 0);
  for (const e of Object.values(items.event)) look('event', e.id, e.title, `${e.location} ${e.notes}`);
  return hits.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title)).slice(0, limit).map(({ score: _, ...h }) => h);
}
