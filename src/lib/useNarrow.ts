import { useSyncExternalStore } from 'react';

function mediaHook(media: string) {
  const query = matchMedia(media);
  const subscribe = (f: () => void) => {
    query.addEventListener('change', f);
    return () => query.removeEventListener('change', f);
  };
  return () => useSyncExternalStore(subscribe, () => query.matches);
}
/** Phones and small tablets: the dock replaces the bar, and details fill the screen. */
export const useNarrow = mediaHook('(max-width: 899px)');
/** Wide enough for details to sit beside the page instead of over it. */
export const useRoomy = mediaHook('(min-width: 1200px)');
