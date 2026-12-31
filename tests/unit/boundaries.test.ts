import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
const read = (dir: string) => files(dir).map((f) => ({ f: f.replaceAll('\\', '/'), s: readFileSync(f, 'utf8') }));
const imports = (s: string) => [...s.matchAll(/(?:from|import)\s+'([^']+)'/g)].map((m) => m[1]);

test('core imports only core, config and ical.js', () => {
  const bad = read('src/core').flatMap(({ f, s }) => imports(s).filter((i) => (i.startsWith('.') ? /\/(app|components|data|lib|state|views)\//.test(i) : i !== 'ical.js')).map((i) => `${f}: ${i}`));
  expect(bad).toEqual([]);
});
test('only the clock file reads the clock or randomness', () => {
  const bad = read('src/core').filter(({ f, s }) => !f.endsWith('util/clock.ts') && /Date\.now\(|new Date\(\)|Math\.random\(|performance\.now\(|randomUUID/.test(s));
  expect(bad.map((x) => x.f)).toEqual([]);
});
test('the browser takes only names and types from the server, and the server takes only core', () => {
  expect(read('src').flatMap(({ f, s }) => imports(s).filter((i) => /convex\/(?!react$|server$|values$)/.test(i.replace(/^@convex-dev\/auth\//, '')) && !i.endsWith('convex/_generated/api.js')).map((i) => `${f}: ${i}`))).toEqual([]);
  expect(read('convex').flatMap(({ f, s }) => imports(s).filter((i) => i.includes('/src/') && !i.includes('/src/core/')).map((i) => `${f}: ${i}`))).toEqual([]);
});
test('no secret is written down in the project', () => {
  const kept = [...read('src'), ...read('convex'), ...read('scripts'), ...['vercel.json', 'README.md', '.env.example', 'package.json'].map((f) => ({ f, s: readFileSync(f, 'utf8') }))];
  expect(kept.filter(({ s }) => /(prod|dev|preview):[a-z]+-[a-z]+-\d+\|\S{8}/.test(s)).map((x) => x.f)).toEqual([]);
});
test('every area colour has a token in both themes', async () => {
  const { AREA_COLOURS } = await import('../../src/config/colours.ts');
  const css = readFileSync('src/styles/theme.css', 'utf8');
  for (const c of AREA_COLOURS) expect(css.match(new RegExp(`--layer-${c}:`, 'g'))?.length, c).toBe(2);
});
