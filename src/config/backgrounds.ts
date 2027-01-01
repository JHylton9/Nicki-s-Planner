/**
 * The site's own backgrounds. The first is the default (DEFAULT_BACKGROUND in src/core/model/photos.ts must name it), and
 * "New every day" goes through them in this order. To add one, put `<id>.large.webp` (2400 px wide),
 * `<id>.medium.webp` (1200) and `<id>.small.webp` (320) in src/assets/backgrounds and list it here.
 * `dim` is how much the picture is darkened so white text stays readable; `focus` is the part to keep when it is cropped.
 */
export const BACKGROUNDS = [
  { id: 'low-tide', name: 'Low tide', dim: 0.42, focus: '50% 50%' },
  { id: 'red-dusk', name: 'Red dusk', dim: 0.08, focus: '50% 60%' },
  { id: 'high-meadow', name: 'High meadow', dim: 0.43, focus: '50% 50%' },
  { id: 'still-water', name: 'Still water', dim: 0.54, focus: '50% 50%' },
  { id: 'dunes', name: 'Dunes', dim: 0.08, focus: '70% 58%' },
  { id: 'green-lake', name: 'Green lake', dim: 0.49, focus: '50% 50%' },
] as const;
