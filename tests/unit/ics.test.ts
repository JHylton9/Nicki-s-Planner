import { describe, expect, test } from 'vitest';
import { parseIcs } from '../../src/core/calendar/parse.ts';
import { expandEvent } from '../../src/core/calendar/expand.ts';
import { planImport, planTodos } from '../../src/core/calendar/planImport.ts';
import { exportIcs } from '../../src/core/calendar/export.ts';
import { checkChange, put } from '../../src/core/model/types.ts';
import { event, task } from './builders.ts';

const cal = (...lines: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...lines, 'END:VCALENDAR'].join('\r\n');
const ev = (...lines: string[]) => ['BEGIN:VEVENT', 'UID:u1', 'DTSTAMP:20270101T000000Z', ...lines, 'END:VEVENT'].join('\r\n');
const days = (e: Parameters<typeof expandEvent>[0], from: string, to: string, tz = 'America/New_York') => expandEvent(e, from, to, tz).map((o) => `${o.day} ${o.startTime ?? 'all day'}`);

describe('reading files', () => {
  test('reads a zoned event, unescaping text and unfolding lines', () => {
    const r = parseIcs(cal('X-WR-CALNAME:Family', ev('DTSTART;TZID=America/New_York:20270115T090000', 'DTEND;TZID=America/New_York:20270115T100000', 'SUMMARY:Dentist\\, with a very long', '  name', 'LOCATION:Main St', 'DESCRIPTION:a\\nb')));
    expect(r.name).toBe('Family');
    expect(r.events[0]).toMatchObject({ uid: 'u1', title: 'Dentist, with a very long name', location: 'Main St', notes: 'a\nb', allDay: false, start: '2027-01-15T09:00', end: '2027-01-15T10:00', tz: 'America/New_York' });
  });
  test('reads all-day events, giving one with no end a single day', () => {
    expect(parseIcs(cal(ev('DTSTART;VALUE=DATE:20270115', 'SUMMARY:Holiday'))).events[0]).toMatchObject({ allDay: true, start: '2027-01-15', end: '2027-01-16', tz: null });
  });
  test('reads UTC times and a length instead of an end', () => {
    expect(parseIcs(cal(ev('DTSTART:20270115T140000Z', 'DURATION:PT1H30M', 'SUMMARY:x'))).events[0]).toMatchObject({ tz: 'UTC', start: '2027-01-15T14:00', end: '2027-01-15T15:30' });
  });
  test('understands Outlook zone names', () => {
    expect(parseIcs(cal(ev('DTSTART;TZID=Eastern Standard Time:20270115T090000', 'SUMMARY:x'))).events[0].tz).toBe('America/New_York');
  });
  test('an unknown zone is kept as local time and reported', () => {
    const r = parseIcs(cal(ev('DTSTART;TZID=Mars/Base:20270115T090000', 'SUMMARY:x')));
    expect(r.events[0].tz).toBeNull();
    expect(r.warnings.join()).toContain('Mars/Base');
  });
  test('an untitled event still comes in', () => expect(parseIcs(cal(ev('DTSTART:20270115T140000Z'))).events[0].title).toBe('(No title)'));
  test('one broken event does not lose the others', () => {
    const r = parseIcs(cal(ev('SUMMARY:No start'), ev('DTSTART:20270115T140000Z', 'SUMMARY:ok').replace('UID:u1', 'UID:u2')));
    expect(r.events.map((e) => e.uid)).toEqual(['u2']);
    expect(r.rejected).toEqual([{ title: 'No start', reason: 'It has no start date.' }]);
  });
  test('the newest revision wins when a file repeats an event', () => {
    const r = parseIcs(cal(ev('SEQUENCE:2', 'DTSTART:20270115T140000Z', 'SUMMARY:new'), ev('SEQUENCE:1', 'DTSTART:20270115T140000Z', 'SUMMARY:old')));
    expect(r.events.map((e) => e.title)).toEqual(['new']);
  });
  test('says so when the file is not a calendar', () => {
    expect(() => parseIcs('<html>sign in</html>')).toThrow('not a calendar file');
    expect(() => parseIcs('')).toThrow('not a calendar file');
  });
  test('brings in to-dos as tasks', () => {
    const r = parseIcs(cal('BEGIN:VTODO', 'UID:t9', 'SUMMARY:Pay rent', 'DUE;VALUE=DATE:20270201', 'STATUS:COMPLETED', 'COMPLETED:20270130T100000Z', 'END:VTODO'));
    expect(r.todos).toEqual([{ uid: 't9', title: 'Pay rent', notes: '', when: null, at: null, due: '2027-02-01', doneAt: '2027-01-30T10:00:00.000Z', done: true }]);
  });
});

describe('repeating events', () => {
  test('keep their local time across a clock change', () => {
    const e = event({ tz: 'America/New_York', start: '2027-03-12T09:00', end: '2027-03-12T10:00', rrule: 'FREQ=DAILY' });
    // New York moves its clocks on 14 March 2027; Jamaica does not.
    expect(days(e, '2027-03-13', '2027-03-15', 'America/Jamaica')).toEqual(['2027-03-13 09:00', '2027-03-14 08:00', '2027-03-15 08:00']);
  });
  test('a UTC end date is read in the event zone, so the last one is not lost or added', () => {
    const e = parseIcs(cal(ev('DTSTART;TZID=America/New_York:20270104T200000', 'DTEND;TZID=America/New_York:20270104T210000', 'RRULE:FREQ=DAILY;UNTIL=20270107T010000Z', 'SUMMARY:x'))).events[0];
    expect(days({ ...event(), ...e }, '2027-01-01', '2027-01-31')).toEqual(['2027-01-04 20:00', '2027-01-05 20:00', '2027-01-06 20:00']);
  });
  test('skipped, moved and cancelled dates are respected', () => {
    const e = parseIcs(cal(
      ev('DTSTART;TZID=America/New_York:20270104T090000', 'DTEND;TZID=America/New_York:20270104T100000', 'RRULE:FREQ=DAILY;COUNT=5', 'EXDATE;TZID=America/New_York:20270105T090000', 'SUMMARY:Stand-up'),
      ev('RECURRENCE-ID;TZID=America/New_York:20270106T090000', 'DTSTART;TZID=America/New_York:20270106T113000', 'DTEND;TZID=America/New_York:20270106T120000', 'SUMMARY:Stand-up (late)'),
      ev('RECURRENCE-ID:20270107T140000Z', 'DTSTART:20270107T140000Z', 'STATUS:CANCELLED', 'SUMMARY:Stand-up'),
    ));
    expect(e.events).toHaveLength(1);
    const o = expandEvent({ ...event(), ...e.events[0] }, '2027-01-01', '2027-01-31', 'America/New_York');
    expect(o.map((x) => `${x.day} ${x.startTime} ${x.title}`)).toEqual(['2027-01-04 09:00 Stand-up', '2027-01-06 11:30 Stand-up (late)', '2027-01-08 09:00 Stand-up']);
  });
  test('an occurrence moved into the visible range from outside it is shown', () => {
    const e = event({ tz: null, rrule: 'FREQ=WEEKLY;COUNT=2', overrides: [{ at: '2027-01-11T09:00', start: '2027-02-02T09:00', end: '2027-02-02T10:00', title: 'Moved', location: '', cancelled: false }] });
    expect(days(e, '2027-02-01', '2027-02-05')).toEqual(['2027-02-02 09:00']);
  });
  test('a yearly all-day birthday shows on its date in any zone', () => {
    const e = event({ allDay: true, tz: null, start: '1990-05-12', end: '1990-05-13', rrule: 'FREQ=YEARLY' });
    expect(days(e, '2027-05-01', '2027-05-31', 'Pacific/Auckland')).toEqual(['2027-05-12 all day']);
  });
  test('a multi-day event that started earlier is still in range, with its last day', () => {
    const e = event({ allDay: true, tz: null, start: '2027-01-01', end: '2027-01-05' });
    expect(expandEvent(e, '2027-01-03', '2027-01-10', 'UTC')[0]).toMatchObject({ day: '2027-01-01', lastDay: '2027-01-04' });
  });
  test('an event ending at midnight does not spill into the next day', () => {
    const e = event({ tz: null, start: '2027-01-04T22:00', end: '2027-01-05T00:00' });
    expect(expandEvent(e, '2027-01-01', '2027-01-10', 'UTC')[0].lastDay).toBe('2027-01-04');
  });
  test('a rule that repeats every second cannot hang the page', () => {
    const e = event({ start: '2000-01-01T00:00', end: '2000-01-01T00:00', rrule: 'FREQ=SECONDLY' });
    const t = performance.now();
    expandEvent(e, '2027-01-01', '2027-01-31', 'UTC');
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('import preview', () => {
  const read = (...l: string[]) => parseIcs(cal(...l)).events;
  const one = read(ev('DTSTART:20270115T140000Z', 'SUMMARY:One'));

  test('new events get the same id every time and are safe to store', () => {
    const a = planImport([], 'c1', one);
    expect(a.added).toHaveLength(1);
    expect(a.added[0].id).toBe(planImport([], 'c1', one).added[0].id);
    expect(checkChange(put('event', a.added[0]))).toBeNull();
  });
  test('importing the same file twice changes nothing', () => {
    const { added } = planImport([], 'c1', one);
    expect(planImport(added, 'c1', one)).toMatchObject({ added: [], changed: [], missing: [], unchanged: 1 });
  });
  test('a changed event is updated in place and keeps its project link', () => {
    const saved = { ...planImport([], 'c1', one).added[0], projectId: 'p1' };
    const { changed } = planImport([saved], 'c1', read(ev('DTSTART:20270116T140000Z', 'SUMMARY:One')));
    expect(changed).toHaveLength(1);
    expect(changed[0].fields).toEqual(['time']);
    expect(changed[0].after).toMatchObject({ id: saved.id, projectId: 'p1', start: '2027-01-16T14:00' });
  });
  test('events gone from the file are flagged, never deleted, and recover if they return', () => {
    const { added } = planImport([], 'c1', one);
    const gone = planImport(added, 'c1', []);
    expect(gone.missing).toEqual([{ ...added[0], missing: true }]);
    const back = planImport(gone.missing, 'c1', one);
    expect(back.changed[0].after.missing).toBe(false);
  });
  test('leaves other calendars alone', () => {
    const { added } = planImport([], 'c1', one);
    expect(planImport(added, 'c2', one)).toMatchObject({ missing: [], added: [{ calendarId: 'c2' }] });
  });
});

describe('export', () => {
  test('an exported event reads back the same', () => {
    const e = event({ title: 'Lunch; with, "Sam"\\', notes: 'line 1\nline 2 ' + 'é'.repeat(80), rrule: 'FREQ=WEEKLY;UNTIL=20270301T090000', exdates: ['2027-01-11T09:00'],
      overrides: [{ at: '2027-01-18T09:00', start: '2027-01-18T11:00', end: '2027-01-18T12:00', title: 'Late', location: '', cancelled: false }] });
    const text = exportIcs([e], [], Date.parse('2027-01-01T00:00:00Z'));
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const { id: _i, calendarId: _c, projectId: _p, missing: _m, ...source } = e;
    expect(parseIcs(text).events[0]).toEqual(source);
  });
  test('dated tasks go out as events, and are not doubled when the file comes back', () => {
    const text = exportIcs([], [task({ when: '2027-01-05', at: '09:00', durationMin: 30, title: 'Pack' }), task({ id: 't2' })], 0);
    expect(text).toContain('SUMMARY:Pack');
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(parseIcs(text)).toMatchObject({ events: [], own: 1 });
  });
});

test('to-dos come in once and later edits here are left alone', () => {
  const todos = [{ uid: 't9', title: 'Pay rent', notes: '', when: null, at: null, due: '2027-02-01', done: false, doneAt: null }];
  const { added } = planTodos({}, todos, 'a1', 0);
  expect(added).toMatchObject([{ title: 'Pay rent', due: '2027-02-01', areaId: 'a1', status: 'todo' }]);
  expect(planTodos({ [added[0].id]: { ...added[0], title: 'edited' } }, todos, 'a1', 0)).toMatchObject({ added: [], already: 1 });
});
