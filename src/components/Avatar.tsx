import { useState } from 'react';
import { cx } from '../lib/format.ts';
import { useProfile } from '../state/profile.ts';

/** The profile photo, or the first letter of the name. */
export function Avatar({ className }: { className?: string }) {
  const profile = useProfile((s) => s.profile);
  const [failed, setFailed] = useState('');
  const url = profile?.avatar?.url;
  return url && url !== failed
    ? <img src={url} alt="" className={cx('shrink-0 rounded-full object-cover', className)} onError={() => setFailed(url)} />
    : <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-tint-strong font-medium uppercase', className)}>{profile?.name.trim()[0] ?? ''}</span>;
}
