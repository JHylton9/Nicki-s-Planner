import { describe, expect, test } from 'vitest';
import { completeTask, descendants, isBlocked, proposeShift, wouldCycle } from '../../src/core/plan/tasks.ts';
import { task } from './builders.ts';

const index = (...ts: ReturnType<typeof task>[]) => Object.fromEntries(ts.map((t) => [t.id, t]));

describe('blocking', () => {
  test('a task is blocked while any blocker is unfinished', () => {
    const all = index(task({ id: 'a' }), task({ id: 'b', blockedBy: ['a'] }));
    expect(isBlocked(all.b, all)).toBe(true);
    all.a = { ...all.a, status: 'done' };
    expect(isBlocked(all.b, all)).toBe(false);
  });
  test('a deleted blocker does not block forever', () => {
    const all = index(task({ id: 'b', blockedBy: ['gone'] }));
    expect(isBlocked(all.b, all)).toBe(false);
  });
  test('refuses a link that would make a loop, direct or indirect', () => {
    const all = index(task({ id: 'a' }), task({ id: 'b', blockedBy: ['a'] }), task({ id: 'c', blockedBy: ['b'] }));
    expect(wouldCycle('a', 'c', all)).toBe(true);
    expect(wouldCycle('a', 'a', all)).toBe(true);
    expect(wouldCycle('c', 'a', all)).toBe(false);
  });
});

describe('shifting dependent tasks', () => {
  test('moves only tasks that would now start before their blocker finishes', () => {
    const all = index(
      task({ id: 'a', when: '2027-01-04', due: '2027-01-08' }),
      task({ id: 'b', blockedBy: ['a'], when: '2027-01-05' }),
      task({ id: 'c', blockedBy: ['a'], when: '2027-01-20' }),
    );
    expect(proposeShift('a', all)).toEqual([{ id: 'b', from: '2027-01-05', to: '2027-01-08', passesDue: false }]);
  });
  test('carries through a chain', () => {
    const all = index(
      task({ id: 'a', when: '2027-01-08' }),
      task({ id: 'b', blockedBy: ['a'], when: '2027-01-05' }),
      task({ id: 'c', blockedBy: ['b'], when: '2027-01-06' }),
    );
    expect(proposeShift('a', all).map((s) => [s.id, s.to])).toEqual([['b', '2027-01-08'], ['c', '2027-01-08']]);
  });
  test('never moves a deadline, and says when the new start passes it', () => {
    const all = index(task({ id: 'a', when: '2027-01-10' }), task({ id: 'b', blockedBy: ['a'], when: '2027-01-05', due: '2027-01-07' }));
    expect(proposeShift('a', all)).toEqual([{ id: 'b', from: '2027-01-05', to: '2027-01-10', passesDue: true }]);
  });
  test('ignores finished and undated tasks', () => {
    const all = index(task({ id: 'a', when: '2027-01-10' }), task({ id: 'b', blockedBy: ['a'], when: '2027-01-05', status: 'done' }), task({ id: 'c', blockedBy: ['a'] }));
    expect(proposeShift('a', all)).toEqual([]);
  });
});

describe('completing', () => {
  const now = Date.parse('2027-01-10T15:00:00Z');
  test('a one-off task is marked done with a time', () => {
    expect(completeTask(task(), '2027-01-10', now, 'new')).toEqual([{ ...task(), status: 'done', doneAt: '2027-01-10T15:00:00.000Z' }]);
  });
  test('a repeating task keeps a finished copy and moves on to its next date', () => {
    const t = task({ when: '2027-01-10', due: '2027-01-12', repeat: { every: 1, unit: 'week', anchor: '2027-01-10' } });
    const [next, copy] = completeTask(t, '2027-01-10', now, 'new');
    expect(next).toMatchObject({ id: 't1', status: 'todo', when: '2027-01-17', due: '2027-01-19' });
    expect(copy).toMatchObject({ id: 'new', status: 'done', when: '2027-01-10', repeat: null });
  });
  test('a long-overdue repeating task skips to a date after today', () => {
    const t = task({ when: '2026-12-01', repeat: { every: 1, unit: 'week', anchor: '2026-12-01' } });
    expect(completeTask(t, '2027-01-10', now, 'new')[0].when).toBe('2027-01-12');
  });
  test('monthly repeats on the 31st do not drift to the 28th', () => {
    const t = task({ when: '2027-01-31', repeat: { every: 1, unit: 'month', anchor: '2027-01-31' } });
    const feb = completeTask(t, '2027-01-31', now, 'new')[0];
    expect(feb.when).toBe('2027-02-28');
    expect(completeTask(feb, '2027-02-28', now, 'new')[0].when).toBe('2027-03-31');
  });
});

test('descendants finds nested sub-tasks', () => {
  const all = index(task({ id: 'a' }), task({ id: 'b', parentId: 'a' }), task({ id: 'c', parentId: 'b' }), task({ id: 'd' }));
  expect(descendants('a', all).map((t) => t.id)).toEqual(['b', 'c']);
});
