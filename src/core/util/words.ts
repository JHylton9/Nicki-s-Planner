/** An error whose message was written for the person using Plot. */
export class PlainError extends Error {}

/** Any other error comes from code or a library, so its message is replaced. */
export const plainly = (e: unknown, otherwise: string) => (e instanceof PlainError ? e.message : otherwise);

const FIELDS: Record<string, string> = { title: 'title is', name: 'name is', notes: 'notes are', location: 'place is' };

/** Turns what `checkChange` found, which names fields and types, into a sentence. */
export function inWords(problem: string): string {
  const [, field, max] = /(\w+) is longer than (\d+)/.exec(problem) ?? [];
  if (field && FIELDS[field]) return `The ${FIELDS[field]} too long. The most is ${Number(max).toLocaleString()} characters.`;
  if (problem.includes('too large') || problem.includes('more than')) return 'It has too many dates, links or words to save.';
  if (problem.includes('.durationMin ')) return 'A length can be from 1 minute to 24 hours.';
  if (problem.includes('.repeat.every ')) return 'Repeats can be from 1 to 999 apart.';
  if (/\.(when|due|at|start|end)\b/.test(problem)) return 'One of the dates or times could not be understood.';
  return 'Something in it could not be used.';
}
