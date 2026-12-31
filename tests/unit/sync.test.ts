import { expect, test } from 'vitest';
import { adoptEdits, applyLocal, applyPull, applyPushResults, emptySync, inverse, nextBatch } from '../../src/core/sync/sync.ts';
import { del, put } from '../../src/core/model/types.ts';
import { task } from './builders.ts';

const t = (title: string, id = 't1') => put('task', task({ id, title }));

test('a local edit shows at once and waits to be sent', () => {
  const s = applyLocal(emptySync(), [t('A')]);
  expect(s.items.task.t1.title).toBe('A');
  expect(nextBatch(s)).toMatchObject([{ kind: 'task', id: 't1', base: 0 }]);
});
test('several edits to one record are sent once, with the latest value', () => {
  const s = applyLocal(applyLocal(emptySync(), [t('A')]), [t('B')]);
  expect(nextBatch(s).map((m) => (m.data as { title: string }).title)).toEqual(['B']);
});
test('an accepted edit leaves the queue and remembers its revision', () => {
  let s = applyLocal(emptySync(), [t('A')]);
  const sent = nextBatch(s);
  s = applyPushResults(s, sent, [{ kind: 'task', id: 't1', ok: true, rev: 5 }]);
  expect(nextBatch(s)).toEqual([]);
  expect(nextBatch(applyLocal(s, [t('B')]))[0].base).toBe(5);
});
test('an edit made while sending stays queued on top of the new revision', () => {
  let s = applyLocal(emptySync(), [t('A')]);
  const sent = nextBatch(s);
  s = applyPushResults(applyLocal(s, [t('B')]), sent, [{ kind: 'task', id: 't1', ok: true, rev: 5 }]);
  expect(nextBatch(s)[0]).toMatchObject({ base: 5, data: { title: 'B' } });
  expect(s.items.task.t1.title).toBe('B');
});
test('a pull adds, updates and removes records but not ones with unsent edits', () => {
  let s = applyPull(emptySync(), { rev: 3, rows: [{ ...t('A'), rev: 1 }, { ...t('X', 't2'), rev: 2 }] });
  s = applyLocal(s, [t('mine')]);
  s = applyPull(s, { rev: 5, rows: [{ ...t('theirs'), rev: 4 }, { ...del('task', 't2'), rev: 5 }] });
  expect(s.items.task.t1.title).toBe('mine');
  expect(s.items.task.t2).toBeUndefined();
  expect(s.rev).toBe(5);
  expect(nextBatch(s)[0].base).toBe(1);
});
test('a clash keeps the saved version on screen and mine to one side', () => {
  let s = applyLocal(emptySync(), [t('mine')]);
  s = applyPushResults(s, nextBatch(s), [{ kind: 'task', id: 't1', ok: false, rev: 9, data: task({ title: 'theirs' }) }]);
  expect(s.items.task.t1.title).toBe('theirs');
  expect(s.conflicts).toMatchObject([{ kind: 'task', id: 't1', mine: { title: 'mine' }, theirs: { title: 'theirs' } }]);
  expect(nextBatch(s)).toEqual([]);
  expect(nextBatch(applyLocal(s, [t('mine')]))[0].base).toBe(9);
});
test('batches stay under the size the server accepts', () => {
  const s = applyLocal(emptySync(), Array.from({ length: 450 }, (_, i) => t('x', `t${i}`)));
  expect(nextBatch(s)).toHaveLength(200);
  const big = applyLocal(emptySync(), Array.from({ length: 40 }, (_, i) => put('task', task({ id: `b${i}`, notes: 'n'.repeat(50_000) }))));
  expect(JSON.stringify(nextBatch(big)).length).toBeLessThan(1_000_000);
});
test('the inverse of a set of changes puts things back', () => {
  const s = applyLocal(emptySync(), [t('A')]);
  const change = [t('B'), t('new', 't2')];
  const undone = applyLocal(applyLocal(s, change), inverse(s, change));
  expect(undone.items).toEqual(s.items);
});
test('our own saved edits are not fetched back, but anything saved in between still is', () => {
  const s = applyLocal(applyPull(emptySync(), { rev: 4, rows: [] }), [t('A'), t('B', 't2')]);
  const saved = (...revs: number[]) => applyPushResults(s, nextBatch(s), revs.map((rev, i) => ({ kind: 'task' as const, id: `t${i + 1}`, ok: true as const, rev }))).rev;
  expect(saved(5, 6)).toBe(6);
  expect(saved(6, 7)).toBe(4);
  expect(saved(5, 7)).toBe(5);
});
test('edits kept from a closed tab show again and are sent on the revision they were made on', () => {
  const saved = applyPull(emptySync(), { rev: 5, rows: [{ ...t('A'), rev: 5 }] });
  const mine = applyLocal(saved, [t('B', 't2')]);
  const closed = applyLocal(applyLocal(saved, [t('C')]), [t('D')]);
  const s = adoptEdits(mine, Object.values(closed.pending));
  expect(s.items.task.t1.title).toBe('D');
  expect(s.items.task.t2.title).toBe('B');
  expect(nextBatch(s)).toMatchObject([{ id: 't2', base: 0 }, { id: 't1', base: 5, data: { title: 'D' } }]);
  expect(new Set(nextBatch(s).map((p) => p.seq)).size).toBe(2);
});
