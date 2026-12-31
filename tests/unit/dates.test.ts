import { expect, test } from 'vitest';
import { addDays, addUnits, diffDays, instantToWall, monthGrid, startOfWeek, wallToInstant } from '../../src/core/dates/dates.ts';

test('adds days across a year end', () => expect(addDays('2026-12-31', 1)).toBe('2027-01-01'));
test('counts days between two dates regardless of clock changes', () => expect(diffDays('2027-03-01', '2027-04-01')).toBe(31));
test('finds the Monday or the Sunday that starts a week', () => {
  expect(startOfWeek('2027-01-01', 1)).toBe('2026-12-28');
  expect(startOfWeek('2027-01-01', 0)).toBe('2026-12-27');
});
test('a month grid is whole weeks that contain the month', () => {
  const g = monthGrid('2027-02-10', 1);
  expect(g[0]).toBe('2027-02-01');
  expect(g).toHaveLength(28);
  expect(monthGrid('2027-01-10', 1)).toHaveLength(35);
});
test('adding a month to the 31st lands on the last day, not the next month', () => {
  expect(addUnits('2027-01-31', 1, 'month')).toBe('2027-02-28');
  expect(addUnits('2028-02-29', 1, 'year')).toBe('2029-02-28');
  expect(addUnits('2027-01-01', 2, 'week')).toBe('2027-01-15');
});
test('converts wall time to an instant on both sides of a clock change', () => {
  expect(new Date(wallToInstant('2027-01-15T09:00', 'America/New_York')).toISOString()).toBe('2027-01-15T14:00:00.000Z');
  expect(new Date(wallToInstant('2027-07-15T09:00', 'America/New_York')).toISOString()).toBe('2027-07-15T13:00:00.000Z');
});
test('converts an instant back to wall time', () => {
  expect(instantToWall(Date.parse('2027-07-15T13:05:00Z'), 'America/New_York')).toBe('2027-07-15T09:05');
  expect(instantToWall(Date.parse('2027-01-01T04:59:00Z'), 'America/Jamaica')).toBe('2026-12-31T23:59');
});
test('is exact on each side of a clock change, including half-hour zones', () => {
  expect(instantToWall(Date.parse('2027-03-14T06:59:00Z'), 'America/New_York')).toBe('2027-03-14T01:59');
  expect(instantToWall(Date.parse('2027-03-14T07:00:00Z'), 'America/New_York')).toBe('2027-03-14T03:00');
  expect(instantToWall(Date.parse('2027-04-03T15:00:00Z'), 'Australia/Lord_Howe')).toBe('2027-04-04T01:30');
  expect(instantToWall(Date.parse('2027-01-01T00:00:00Z'), 'Asia/Kathmandu')).toBe('2027-01-01T05:45');
});
test('converting thousands of repeated times is quick', () => {
  const t = performance.now();
  for (let i = 0; i < 100_000; i++) wallToInstant(`2027-01-${10 + (i % 20)}T09:00`, 'America/New_York');
  expect(performance.now() - t).toBeLessThan(700);
});
