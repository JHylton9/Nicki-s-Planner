import { expect, test } from 'vitest';
import { parseQuickAdd } from '../../src/core/plan/quickAdd.ts';

const ctx = { today: '2027-01-06', projects: [{ id: 'p1', name: 'House move' }], areas: [{ id: 'a1', name: 'Health' }] }; // a Wednesday
const p = (s: string) => parseQuickAdd(s, ctx);

test('plain text is just a title', () => expect(p('Buy milk')).toEqual({ title: 'Buy milk', when: null, at: null, durationMin: null, due: null, projectId: null, areaId: null }));
test('reads day, time and length', () => expect(p('Call movers tomorrow 3pm 45m')).toMatchObject({ title: 'Call movers', when: '2027-01-07', at: '15:00', durationMin: 45 }));
test('a weekday means the next one, never today', () => {
  expect(p('Gym fri')).toMatchObject({ title: 'Gym', when: '2027-01-08' });
  expect(p('Gym wednesday').when).toBe('2027-01-13');
});
test('due takes the date after it and leaves the start empty', () => expect(p('Renew passport due 2027-02-01')).toMatchObject({ title: 'Renew passport', when: null, due: '2027-02-01' }));
test('reads both a start and a deadline', () => expect(p('Write report today due fri')).toMatchObject({ when: '2027-01-06', due: '2027-01-08' }));
test('reads month names, rolling a past date to next year', () => {
  expect(p('Party 12 feb').when).toBe('2027-02-12');
  expect(p('Party jan 2').when).toBe('2028-01-02');
});
test('a time with no day means today', () => expect(p('Standup 9:30am')).toMatchObject({ when: '2027-01-06', at: '09:30' }));
test('matches a project or area by the start of its name', () => {
  expect(p('Pack boxes #house')).toMatchObject({ title: 'Pack boxes', projectId: 'p1' });
  expect(p('Book checkup @health')).toMatchObject({ title: 'Book checkup', areaId: 'a1' });
});
test('leaves an unknown tag and an impossible date in the title', () => {
  expect(p('Fix #unknown')).toMatchObject({ title: 'Fix #unknown', projectId: null });
  expect(p('Party 31 feb')).toMatchObject({ title: 'Party 31 feb', when: null });
});
test('does not mistake ordinary words for dates', () => {
  expect(p('Read chapter 12')).toMatchObject({ title: 'Read chapter 12', when: null, at: null });
  expect(p('Watch the sun rise').title).toBe('Watch the sun rise');
  expect(p('Sat down with Sam').title).toBe('Sat down with Sam');
});
