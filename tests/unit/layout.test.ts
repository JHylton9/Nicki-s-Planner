import { expect, test } from 'vitest';
import { layoutColumns } from '../../src/core/plan/layout.ts';

const lay = (...b: Array<[number, number]>) => layoutColumns(b.map(([start, end]) => ({ start, end }))).map((x) => `${x.col}/${x.cols}`);
test('blocks that do not overlap use the full width', () => expect(lay([540, 600], [600, 660])).toEqual(['0/1', '0/1']));
test('overlapping blocks share the width side by side', () => expect(lay([540, 660], [570, 600], [600, 660])).toEqual(['0/2', '1/2', '1/2']));
test('a later separate block is not squeezed by an earlier clash', () => expect(lay([540, 600], [540, 600], [700, 760])).toEqual(['0/2', '1/2', '0/1']));
test('keeps the order it was given', () => expect(lay([700, 760], [540, 600])).toEqual(['0/1', '0/1']));
