import { cx } from '../lib/format.ts';

/** The Parcel P. The stem follows the text colour, so the mark works on light, dark and artwork. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 34 40" className={cx('shrink-0', className)} aria-hidden>
    <rect width="12.8" height="40" rx="1" fill="currentColor" />
    <path d="M14.7 0h6.5a12.7 12.7 0 0 1 12.67 11.8H14.7z" fill="var(--brand)" />
    <path d="M14.7 13.6h19.17A12.7 12.7 0 0 1 21.2 25.4h-6.5z" fill="var(--brand-soft)" />
  </svg>
);

/** The mark and the name. Its size follows the font size. `large` is the full lockup, for a page that opens with it. */
export const Logo = ({ large, className }: { large?: boolean; className?: string }) => (
  <span className={cx('inline-flex items-center gap-[0.34em] leading-none font-medium tracking-[-0.055em]', className)}>
    <Mark className={cx('w-auto', large ? 'h-[1.4em]' : 'h-[1.12em]')} />Plot
  </span>
);
