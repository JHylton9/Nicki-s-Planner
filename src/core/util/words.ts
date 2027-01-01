/** An error whose message was written for the person using Plot. Any other message stays out of sight. */
export class PlainError extends Error {}
export const plainly = (e: unknown, otherwise: string) => (e as Error).message || otherwise;
export const inWords = (problem: string) => problem;
