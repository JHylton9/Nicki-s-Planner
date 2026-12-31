/** The only core file that may read the clock or randomness. Everything else takes them as inputs. */
export const systemNow = (): number => Date.now();
export const newId = (): string => globalThis.crypto.randomUUID();
