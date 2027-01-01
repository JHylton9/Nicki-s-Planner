/**
 * What each person may upload. Change these to match the storage you pay for: the server enforces them and the
 * browser shrinks pictures to fit. At these limits one person can hold about 30 MB.
 */
export const PHOTO_LIMITS = {
  background: { count: 12, bytes: 2_500_000, pixels: 2400 },
  avatar: { count: 1, bytes: 300_000, pixels: 384 },
} as const;
export type PhotoKind = keyof typeof PHOTO_LIMITS;
/** No SVG, which can carry scripts. */
export const PHOTO_TYPES: readonly string[] = ['image/webp', 'image/jpeg', 'image/png'];
export const MAX_NAME = 60;
/** What an account shows until the person chooses something else. */
export const DEFAULT_BACKGROUND = 'site:low-tide';
