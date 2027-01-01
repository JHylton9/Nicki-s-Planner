import { crc32, deflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { planRestore, writeBackup } from '../../src/core/sync/backup.ts';
import { emptyItems } from '../../src/core/model/types.ts';
import { unzipCalendars } from '../../src/lib/zip.ts';
import { task } from './builders.ts';

function zip(files: Record<string, string>, stored = false): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = stored ? raw : deflateRawSync(raw);
    const n = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(stored ? 0 : 8, 4);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, n, data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, n]));
    parts.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

test('reads the calendars out of a Google export', async () => {
  const files = { 'nicki@example.com.ics': 'BEGIN:VCALENDAR é', 'Family.ics': 'BEGIN:VCALENDAR 2', 'readme.txt': 'no' };
  const expected = [{ name: 'nicki@example.com.ics', text: 'BEGIN:VCALENDAR é' }, { name: 'Family.ics', text: 'BEGIN:VCALENDAR 2' }];
  expect(await unzipCalendars(zip(files))).toEqual(expected);
  expect(await unzipCalendars(zip(files, true))).toEqual(expected);
});
test('refuses a zip that unpacks to something enormous', async () => {
  await expect(unzipCalendars(zip({ 'bomb.ics': 'A'.repeat(60_000_000) }))).rejects.toThrow('too large');
});
test('explains a damaged zip', async () => {
  await expect(unzipCalendars(new Uint8Array([80, 75, 3, 4, 1, 2]))).rejects.toThrow('could not be read');
});

test('a backup restores everything it held', () => {
  const items = { ...emptyItems(), task: { t1: task() } };
  expect(planRestore(writeBackup(items, 0), emptyItems())).toMatchObject({ added: 1, changed: 0, changes: [{ kind: 'task', id: 't1', data: task() }], rejected: 0 });
});
test('restoring skips what is identical, updates what differs and deletes nothing', () => {
  const file = writeBackup({ ...emptyItems(), task: { a: task({ id: 'a' }), b: task({ id: 'b', title: 'old' }) } }, 0);
  const now = { ...emptyItems(), task: { a: task({ id: 'a' }), b: task({ id: 'b', title: 'new' }), c: task({ id: 'c' }) } };
  expect(planRestore(file, now)).toMatchObject({ added: 0, changed: 1, changes: [{ id: 'b', data: { title: 'old' } }] });
});
test('damaged records are counted, and other files are refused', () => {
  const bad = JSON.stringify({ app: 'nickis-planner', schema: 1, items: { task: { x: { id: 'x' } }, user: { y: {} } } });
  expect(planRestore(bad, emptyItems())).toMatchObject({ changes: [], rejected: 1 });
  expect(() => planRestore('{}', emptyItems())).toThrow('not a Plot backup');
  expect(() => planRestore('nope', emptyItems())).toThrow('not a Plot backup');
  expect(() => planRestore(JSON.stringify({ app: 'nickis-planner', schema: 99, items: {} }), emptyItems())).toThrow('newer version');
});
