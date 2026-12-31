import { expect, test } from 'vitest';
import { search } from '../../src/core/plan/search.ts';
import { emptyItems } from '../../src/core/model/types.ts';
import { event, project, task } from './builders.ts';

const items = { ...emptyItems(), task: { a: task({ id: 'a', title: 'Book the venue' }), b: task({ id: 'b', title: 'Old venue notes', status: 'done' }), c: task({ id: 'c', title: 'Other', notes: 'ask about the venue' }) }, project: { p: project({ id: 'p', name: 'Venue search' }) }, event: { e: event({ id: 'e', title: 'Café venue visit', location: 'Kingston' }) } };
const ids = (q: string) => search(items, q).map((h) => h.id);

test('ranks titles that start with the words first and finished tasks last', () => expect(ids('venue')).toEqual(['p', 'a', 'e', 'c', 'b']));
test('needs every word, in any order, ignoring case and accents', () => expect(ids('VISIT cafe')).toEqual(['e']));
test('finds events by place', () => expect(ids('kingston')).toEqual(['e']));
test('an empty search finds nothing', () => expect(ids('  ')).toEqual([]));
