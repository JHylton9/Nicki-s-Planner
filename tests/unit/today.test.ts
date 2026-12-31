import { expect, test } from 'vitest';
import { buildToday, inInbox, taskPlace } from '../../src/core/plan/today.ts';
import { project, task } from './builders.ts';

const today = '2027-01-06';

test('sorts open tasks into overdue, today and coming up, once each', () => {
  const tasks = [
    task({ id: 'late', when: '2027-01-05' }),
    task({ id: 'missed', due: '2027-01-01', when: '2027-01-06' }),
    task({ id: 'now', when: today }),
    task({ id: 'dueNow', due: today }),
    task({ id: 'soon', due: '2027-01-10' }),
    task({ id: 'far', due: '2027-03-10' }),
    task({ id: 'done', when: today, status: 'done' }),
    task({ id: 'some', when: today, someday: true }),
  ];
  const t = buildToday(tasks, today);
  expect(t.overdue.map((x) => x.id)).toEqual(['missed', 'late']);
  expect(t.today.map((x) => x.id)).toEqual(['now', 'dueNow']);
  expect(t.upcoming.map((x) => x.id)).toEqual(['soon']);
});
test('a started task with a later deadline is today work, not overdue', () => {
  expect(buildToday([task({ when: '2027-01-04', due: '2027-01-09' })], today).today).toHaveLength(1);
});
test('timed tasks come first in time order', () => {
  const t = buildToday([task({ id: 'x', when: today }), task({ id: 'b', when: today, at: '14:00' }), task({ id: 'a', when: today, at: '09:00' })], today);
  expect(t.today.map((x) => x.id)).toEqual(['a', 'b', 'x']);
});
test('planned minutes are unknown, not zero, when nothing has a length', () => {
  expect(buildToday([task({ when: today })], today).planned).toEqual({ minutes: null, withLength: 0, total: 1 });
  expect(buildToday([task({ when: today, durationMin: 30 }), task({ id: 'b', when: today })], today).planned).toEqual({ minutes: 30, withLength: 1, total: 2 });
});
test('the inbox holds only tasks with no home and no date', () => {
  expect(inInbox(task())).toBe(true);
  expect(inInbox(task({ when: today }))).toBe(false);
  expect(inInbox(task({ areaId: 'a' }))).toBe(false);
  expect(inInbox(task({ parentId: 'x' }))).toBe(false);
  expect(inInbox(task({ status: 'done' }))).toBe(false);
});
test('a task takes its area from its project', () => {
  const projects = { p1: project({ areaId: 'a1' }) };
  expect(taskPlace(task({ projectId: 'p1', areaId: 'zzz' }), projects)).toEqual({ projectId: 'p1', areaId: 'a1' });
});
