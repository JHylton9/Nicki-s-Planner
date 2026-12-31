/** Identity colours for areas and calendars. Each id has a `--layer-<id>` token in both themes. */
export const AREA_COLOURS = ['blue', 'orange', 'green', 'violet', 'gold', 'teal', 'rose', 'slate'] as const;
export type AreaColour = (typeof AREA_COLOURS)[number];
