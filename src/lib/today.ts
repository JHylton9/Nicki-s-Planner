import { useEffect, useState } from 'react';
import { instantToWall } from '../core/dates/dates.ts';
import { systemNow } from '../core/util/clock.ts';
import { VIEWER_TZ } from './format.ts';

export const wallNow = () => instantToWall(systemNow(), VIEWER_TZ);
export const todayNow = () => wallNow().slice(0, 10);

/** The current local 'YYYY-MM-DDTHH:mm'. Updates while the page stays open, including past midnight. */
export function useWallNow(): string {
  const [now, setNow] = useState(wallNow);
  useEffect(() => {
    const t = setInterval(() => setNow(wallNow()), 20_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
export const useToday = () => useWallNow().slice(0, 10);
