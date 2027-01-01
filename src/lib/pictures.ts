const files = import.meta.glob<string>('../assets/backgrounds/*.webp', { eager: true, query: '?url', import: 'default' });

/** The address of one of the site's own backgrounds. */
export const pictureUrl = (id: string, size: 'large' | 'medium' | 'small') => files[`../assets/backgrounds/${id}.${size}.webp`];
/** For a small preview, which on a phone needs only the smallest file. */
export const previewOf = (id: string) => ({ src: pictureUrl(id, 'medium'), srcSet: `${pictureUrl(id, 'small')} 320w, ${pictureUrl(id, 'medium')} 1200w`, sizes: '(max-width: 640px) 160px, 320px' });
