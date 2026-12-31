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
test('the browser never imports server code, and deployed functions never import the local stand-ins', () => {
  expect(read('src').flatMap(({ f, s }) => imports(s).filter((i) => /server\/|neondatabase|pglite|^jose$/.test(i)).map((i) => `${f}: ${i}`))).toEqual([]);
  expect([...read('api'), ...read('server').filter(({ f }) => !f.endsWith('/local.ts'))].flatMap(({ f, s }) => imports(s).filter((i) => /local\.ts|pglite/.test(i)).map((i) => `${f}: ${i}`))).toEqual([]);
});
test('every area colour has a token in both themes', async () => {
  const { AREA_COLOURS } = await import('../../src/config/colours.ts');
  const css = readFileSync('src/styles/theme.css', 'utf8');
  for (const c of AREA_COLOURS) expect(css.match(new RegExp(`--layer-${c}:`, 'g'))?.length, c).toBe(2);
});
