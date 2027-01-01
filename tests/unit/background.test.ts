import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BACKGROUNDS } from '../../src/config/backgrounds.ts';
import { addDays } from '../../src/core/dates/dates.ts';
import { DEFAULT_BACKGROUND } from '../../src/core/model/photos.ts';
import { chooseBackground, dimFor, ofTheDay } from '../../src/core/plan/background.ts';

const site = [{ id: 'a', dim: 0 }, { id: 'b', dim: 0 }, { id: 'c', dim: 0 }];
const mine = [{ id: 'p1', dim: 0 }, { id: 'p2', dim: 0 }];
const pick = (choice: string, own = mine, day = '2027-01-06') => chooseBackground(choice, site, own, day).id;

test('the picture changes every day and goes through them all, across a new year and before the start', () => {
  for (const start of ['2026-12-30', '2025-12-30']) {
    const seen = site.map((_, i) => ofTheDay(site, addDays(start, i)).id);
    expect(new Set(seen).size).toBe(3);
    expect(ofTheDay(site, addDays(start, 3)).id).toBe(seen[0]);
  }
});
test('a saved choice is kept, and one that is gone falls back to the default', () => {
  expect(pick('daily')).not.toBe(pick('daily', mine, '2027-01-07'));
  expect(pick('site:b')).toBe('b');
  expect(pick('photo:p2')).toBe('p2');
  expect(['p1', 'p2']).toContain(pick('mine'));
  expect(pick('mine')).not.toBe(pick('mine', mine, '2027-01-07'));
  for (const gone of ['photo:zz', 'site:zz', 'nonsense']) expect(pick(gone)).toBe('a');
  expect(pick('mine', [])).toBe('a');
});
test('bright pictures are darkened and dark ones left alone', () => {
  const flat = (c: number) => Array.from({ length: 40 }, () => [c, c, c, 255]).flat();
  expect(dimFor(flat(255))).toBeCloseTo(0.58);
  expect(dimFor(flat(20))).toBe(0.08);
  expect(dimFor(flat(200))).toBeGreaterThan(dimFor(flat(140)));
});
test('the default is a listed background, and the first one', () => expect(DEFAULT_BACKGROUND).toBe(`site:${BACKGROUNDS[0].id}`));
test('every listed background has its three files', () => {
  for (const b of BACKGROUNDS) for (const size of ['large', 'medium', 'small']) expect(existsSync(`src/assets/backgrounds/${b.id}.${size}.webp`), `${b.id}.${size}`).toBe(true);
});
