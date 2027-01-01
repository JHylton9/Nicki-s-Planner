import { describe, expect, test } from 'vitest';
import { parseIcs } from '../../src/core/calendar/parse.ts';
import { planImport, planTodos } from '../../src/core/calendar/planImport.ts';
import { checkChange, put, type Task } from '../../src/core/model/types.ts';
import { inWords, PlainError, plainly } from '../../src/core/util/words.ts';

// People must never read a field name, a type, or a library's own error.
const INTERNAL = /\b(task|event|area|project|calendar)\.|must be|format|object|record|\bid\b|invalid|undefined|null|[a-z][A-Z]/;
const TASK: Task = {
  id: 't', title: 'Ok', notes: '', projectId: null, areaId: null, parentId: null, status: 'todo', doneAt: null, someday: false, when: null, at: null,
  durationMin: null, due: null, blockedBy: [], eventIds: [], repeat: null, order: 0, createdAt: '2027-01-01T00:00:00.000Z',
};
const why = (over: Partial<Task>) => inWords(checkChange(put('task', { ...TASK, ...over }))!);

describe('reasons a change was not saved', () => {
  test.each([
    ['a long title', { title: 'x'.repeat(1001) }, /^The title is too long/],
    ['long notes', { notes: 'x'.repeat(50_001) }, /^The notes are too long/],
    ['a length over a day', { durationMin: 2000 }, /^A length can be from 1 minute to 24 hours/],
    ['too many links', { blockedBy: Array.from({ length: 101 }, (_, i) => `t${i}`) }, /^It has too many/],
    ['a repeat too far apart', { repeat: { every: 1000, unit: 'day', anchor: '2027-01-01' } }, /^Repeats can be/],
    ['a wrong date', { when: 'soon' }, /^One of the dates/],
    ['anything else', { order: Number.NaN }, /^Something in it/],
  ] as Array<[string, Partial<Task>, RegExp]>)('%s', (_, over, words) => {
    expect(why(over)).toMatch(words);
    expect(why(over)).not.toMatch(INTERNAL);
  });
});

test('only messages written for people are shown', () => {
  expect(plainly(new PlainError('This file is empty.'), 'Other')).toBe('This file is empty.');
  expect(plainly(new TypeError('x is not a function'), 'This file could not be read.')).toBe('This file could not be read.');
});

test.each([
  ['a start that is not a date', 'DTSTART:garbage'],
  ['an impossible date', 'DTSTART;VALUE=DATE:20271399'],
  ['a repeat rule that makes no sense', 'DTSTART:20270101T100000Z\r\nRRULE:FREQ=NOPE'],
  ['a length that makes no sense', 'DTSTART:20270101T100000Z\r\nDURATION:xx'],
  ['a title that is too long', `DTSTART:20270101T100000Z\r\nSUMMARY:${'x'.repeat(1001)}`],
])('an import explains %s plainly', (_, lines) => {
  const file = (kind: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:${kind}\r\nUID:a\r\n${lines}\r\nEND:${kind}\r\nEND:VCALENDAR`;
  let reasons: string[];
  try {
    const event = parseIcs(file('VEVENT'));
    const todo = parseIcs(file('VTODO'));
    reasons = [...event.rejected, ...planImport([], 'c', event.events).rejected, ...todo.rejected, ...planTodos({}, todo.todos, null, 0).rejected].map((r) => r.reason);
  } catch (e) {
    reasons = [plainly(e, 'This file could not be read.')];
  }
  for (const r of reasons) expect(r).not.toMatch(INTERNAL);
});
