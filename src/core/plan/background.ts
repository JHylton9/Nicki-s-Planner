import { diffDays } from '../dates/dates.ts';

/** The same picture all day for everyone, and a different one the next day. */
export const ofTheDay = <T>(list: readonly T[], day: string): T => list[((diffDays('2026-01-01', day) % list.length) + list.length) % list.length];

export interface Background {
  id: string;
  dim: number;
}
/** What to show for a saved choice. Anything that no longer exists falls back to the first of the site's own. */
export function chooseBackground<S extends Background, P extends Background>(choice: string, site: readonly S[], mine: readonly P[], day: string): S | P {
  if (choice === 'daily') return ofTheDay(site, day);
  if (choice === 'mine' && mine.length) return ofTheDay(mine, day);
  const [kind, id] = [choice.slice(0, choice.indexOf(':')), choice.slice(choice.indexOf(':') + 1)];
  const fixed = kind === 'site' ? site.find((b) => b.id === id) : kind === 'photo' ? mine.find((b) => b.id === id) : undefined;
  return fixed ?? site[0];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toScreen = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
/** How much black, from 0.08 to 0.6, makes white text readable over all but the brightest tenth of a small RGBA picture. */
export function dimFor(rgba: ArrayLike<number>): number {
  const light: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) light.push(0.2126 * toLinear(rgba[i] / 255) + 0.7152 * toLinear(rgba[i + 1] / 255) + 0.0722 * toLinear(rgba[i + 2] / 255));
  light.sort((a, b) => a - b);
  const bright = toScreen(light[Math.floor(light.length * 0.9)]);
  return Math.round(Math.min(0.6, Math.max(0.08, 1 - 0.42 / Math.max(bright, 0.01))) * 100) / 100;
}
