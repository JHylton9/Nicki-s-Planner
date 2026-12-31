/** A small runtime shape checker. The server validates every write with it, and types derive from it. */
export type Check<T> = ((value: unknown, path: string) => string | null) & { readonly type?: T };
export type Of<C> = C extends Check<infer T> ? T : never;

export const str = (max: number, pattern?: RegExp): Check<string> => (v, p) =>
  typeof v !== 'string' ? `${p} must be text` : v.length > max ? `${p} is longer than ${max} characters` : pattern && !pattern.test(v) ? `${p} has the wrong format` : null;

export const bool: Check<boolean> = (v, p) => (typeof v === 'boolean' ? null : `${p} must be true or false`);

export const num = (min: number, max: number, whole = true): Check<number> => (v, p) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!whole || Number.isInteger(v)) ? null : `${p} must be a number from ${min} to ${max}`;

export const oneOf = <const T extends string>(options: readonly T[]): Check<T> => (v, p) =>
  options.includes(v as T) ? null : `${p} must be one of ${options.join(', ')}`;

export const nullable = <T>(check: Check<T>): Check<T | null> => (v, p) => (v === null ? null : check(v, p));

export const list = <T>(check: Check<T>, max: number): Check<T[]> => (v, p) => {
  if (!Array.isArray(v)) return `${p} must be a list`;
  if (v.length > max) return `${p} has more than ${max} entries`;
  for (let i = 0; i < v.length; i++) {
    const problem = check(v[i], `${p}[${i}]`);
    if (problem) return problem;
  }
  return null;
};

export const shape = <S extends Record<string, Check<unknown>>>(fields: S): Check<{ [K in keyof S]: Of<S[K]> }> => {
  const keys = Object.keys(fields);
  return (v, p) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return `${p} must be an object`;
    for (const k of Object.keys(v)) if (!Object.hasOwn(fields, k)) return `${p}.${k} is not a known field`;
    for (const k of keys) {
      const problem = fields[k]((v as Record<string, unknown>)[k], `${p}.${k}`);
      if (problem) return problem;
    }
    return null;
  };
};
