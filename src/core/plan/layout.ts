/** Places overlapping blocks side by side. Times are minutes from midnight. */
export function layoutColumns(blocks: Array<{ start: number; end: number }>): Array<{ col: number; cols: number }> {
  const out = blocks.map(() => ({ col: 0, cols: 1 }));
  const order = blocks.map((_, i) => i).sort((a, b) => blocks[a].start - blocks[b].start || blocks[b].end - blocks[a].end);
  let group: number[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const i of group) out[i].cols = ends.length;
    group = [];
    ends = [];
  };
  for (const i of order) {
    if (ends.length && blocks[i].start >= Math.max(...ends)) close();
    const free = ends.findIndex((end) => end <= blocks[i].start);
    const col = free < 0 ? ends.length : free;
    ends[col] = blocks[i].end;
    out[i].col = col;
    group.push(i);
  }
  close();
  return out;
}
