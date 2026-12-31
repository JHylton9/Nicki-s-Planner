import { useSyncExternalStore } from 'react';

const query = matchMedia('(max-width: 899px)');
const subscribe = (f: () => void) => {
  query.addEventListener('change', f);
  return () => query.removeEventListener('change', f);
};
export const useNarrow = () => useSyncExternalStore(subscribe, () => query.matches);
