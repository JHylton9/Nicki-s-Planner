const sortKeys = (_: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

/** Whether two stored records hold the same values, whatever the order of their fields. */
export const same = (a: unknown, b: unknown) => JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);
export const byteSize = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
