import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/format.ts';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-foreground hover:opacity-90 border border-transparent',
  secondary: 'bg-surface text-foreground border border-border hover:bg-surface-secondary',
  ghost: 'bg-transparent text-foreground border border-transparent hover:bg-surface-secondary',
  danger: 'bg-danger text-white border border-transparent hover:opacity-90',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: ReactNode; busy?: boolean }>(
  function Button({ variant = 'secondary', size = 'md', icon, busy, className, children, disabled, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || busy}
        className={cx(
          'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
          size === 'sm' ? 'h-7 px-2.5 text-[0.8125rem]' : 'h-9 px-3.5',
          VARIANTS[variant],
          className,
        )}
        {...rest}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
        {children}
      </button>
    );
  },
);

export function IconButton({ label, className, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        'inline-flex size-8 items-center justify-center rounded-md transition-colors disabled:opacity-40 [&_svg]:size-4',
        active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-surface-secondary',
        className,
      )}
      {...rest}
    />
  );
}

const INFO_TIP_CLOSE = 'planner:infotip-close';

export function InfoTip({ text, label = 'About this chart' }: { text: string; label?: string }) {
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; side: 'left' | 'bottom'; caret: number } | null>(null);

  const close = useCallback(() => setOpen(false), []);

  const place = useCallback(() => {
    const btn = btnRef.current;
    const bubble = bubbleRef.current;
    if (!btn || !bubble) return;
    const r = btn.getBoundingClientRect();
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;
    const gap = 10;
    const pad = 8;
    let left = r.left - gap - bw;
    let top = r.top + r.height / 2 - bh / 2;
    let side: 'left' | 'bottom' = 'left';
    if (left < pad) {
      side = 'bottom';
      left = Math.min(r.right - bw, window.innerWidth - pad - bw);
      left = Math.max(pad, left);
      top = r.bottom + gap;
      if (top + bh > window.innerHeight - pad) top = Math.max(pad, r.top - gap - bh);
    } else {
      top = Math.max(pad, Math.min(top, window.innerHeight - pad - bh));
    }
    const raw = side === 'left' ? r.top + r.height / 2 - top : r.left + r.width / 2 - left;
    const caret = Math.min(Math.max(raw, 16), (side === 'left' ? bh : bw) - 16);
    setPos({ top, left, side, caret });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
    const id = requestAnimationFrame(place);
    return () => cancelAnimationFrame(id);
  }, [open, place, text]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || bubbleRef.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener(INFO_TIP_CLOSE, close);
    window.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener(INFO_TIP_CLOSE, close);
      window.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', place);
    };
  }, [open, close, place]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          window.dispatchEvent(new Event(INFO_TIP_CLOSE));
          setOpen(true);
        }}
        className={cx(
          'inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-secondary hover:text-foreground',
          open && 'bg-surface-secondary text-foreground',
        )}
      >
        <Info className="size-4" aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={bubbleRef}
            id={id}
            role="dialog"
            aria-label={label}
            className="info-tip pointer-events-auto fixed z-[720] w-max max-w-[min(20rem,calc(100vw-1.5rem))] px-3 py-2 text-sm font-medium leading-snug"
            style={{
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              visibility: pos ? 'visible' : 'hidden',
              ['--caret' as string]: `${Math.max(12, pos?.caret ?? 16)}px`,
            }}
            data-side={pos?.side ?? 'left'}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}

export function Card({ title, actions, children, className, eyebrow, bodyClass, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; eyebrow?: ReactNode; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={cx('rounded-lg border border-border bg-surface shadow-surface flex flex-col min-w-0', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-3 pt-3 pb-2 sm:px-4">
          <div className="min-w-0">
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            {title && <h2 className="text-[0.95rem] font-semibold leading-tight truncate">{title}</h2>}
          </div>
          {actions && <div className="flex max-w-full flex-wrap items-center justify-end gap-1">{actions}</div>}
        </header>
      )}
      <div className={cx('min-h-0 flex-1 px-3 pb-3 sm:px-4 sm:pb-4', !title && !actions && 'pt-4', bodyClass)}>{children}</div>
    </section>
  );
}

export function Badge({ children, tone = 'neutral', className, title }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent'; className?: string; title?: string }) {
  const tones = {
    neutral: 'bg-surface-secondary text-foreground',
    success: 'bg-success/12 text-success',
    warning: 'bg-warning/15 text-warning',
    danger: 'bg-danger/12 text-danger',
    info: 'bg-info/12 text-info',
    accent: 'bg-accent text-accent-foreground',
  };
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  );
}

export function LayerDot({ layer, className }: { layer: string; className?: string }) {
  return <span aria-hidden className={cx('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: `var(--layer-${layer}, var(--muted))` }} />;
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1 text-sm', className)}>
      <span className="eyebrow">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cx(
        'h-9 w-full rounded-md border-(length:--field-border) border-border bg-surface px-2.5 text-foreground placeholder:text-muted focus:border-focus focus:outline-none',
        className,
      )}
      {...rest}
    />
  );
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx('h-9 rounded-md border-(length:--field-border) border-border bg-surface px-2 text-foreground focus:border-focus focus:outline-none', className)}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Checkbox({ checked, onChange, label, className, disabled, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; className?: string; disabled?: boolean; indeterminate?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate;
  }, [indeterminate]);
  return (
    <label className={cx('flex items-center gap-2 text-sm cursor-pointer select-none', disabled && 'opacity-50', className)}>
      <input ref={ref} type="checkbox" className="size-4 accent-(--accent)" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 flex-1">{label}</span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  size = 'sm',
  thumb,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  size?: 'sm' | 'md';
  thumb?: ReactNode;
  title?: string;
}) {
  const id = useId();
  const md = size === 'md';
  const control = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label == null ? title : undefined}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        // All px, not rem: the root font size is 14px, so rem sizes mixed with px offsets drift off
        // centre. Flex centring gives an even 2px gap inside the border; the thumb slides with a transform.
        'flex shrink-0 items-center rounded-full border border-border px-[2px] transition-colors duration-200 disabled:opacity-50',
        md ? 'h-[30px] w-[58px]' : 'h-[20px] w-[36px]',
        checked ? (md ? 'bg-surface-secondary' : 'bg-accent') : md ? 'bg-foreground/80' : 'bg-foreground/25',
      )}
    >
      <span
        className={cx(
          'flex items-center justify-center rounded-full shadow-sm transition-[translate,background-color,color] duration-200 ease-out',
          // Travel = inner width (w - 2px border) - 4px padding - thumb.
          md ? 'size-[24px]' : 'size-[14px]',
          checked ? (md ? 'translate-x-[28px]' : 'translate-x-[16px]') : 'translate-x-0',
          checked ? (md ? 'bg-accent text-accent-foreground' : 'bg-surface') : 'bg-surface text-foreground',
        )}
      >
        {thumb}
      </span>
    </button>
  );
  if (label == null) return control;
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <label htmlFor={id} className={cx('min-w-0 flex-1 cursor-pointer', disabled && 'opacity-50')}>
        {label}
      </label>
      {control}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md', label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode; title?: string }>; size?: Size; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-border bg-surface-secondary p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-[calc(var(--radius-md)-2px)] font-medium whitespace-nowrap transition-colors',
            size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm',
            value === o.value ? 'bg-surface text-foreground shadow-surface' : 'text-muted hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: Array<{ value: T; label: ReactNode; hidden?: boolean }> }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-x-1 border-b border-border">
      {tabs
        .filter((t) => !t.hidden)
        .map((t) => (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={value === t.value}
            onClick={() => onChange(t.value)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap',
              value === t.value ? 'border-accent text-foreground' : 'border-transparent text-muted hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
    </div>
  );
}

export function Spinner({ label, className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cx('flex items-center gap-2 text-sm text-muted', className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label ?? 'Loading…'}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('skeleton', className)} />;
}

export function EmptyState({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-muted [&_svg]:size-6">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', title, children, className, onClose }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children?: ReactNode; className?: string; onClose?: () => void }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle;
  const tones = {
    info: 'border-info/30 bg-info/8',
    warning: 'border-warning/40 bg-warning/10',
    danger: 'border-danger/35 bg-danger/8',
    success: 'border-success/35 bg-success/8',
  };
  const iconTone = { info: 'text-info', warning: 'text-warning', danger: 'text-danger', success: 'text-success' };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex gap-2.5 rounded-md border px-3 py-2.5 text-sm', tones[tone], className)}>
      <Icon className={cx('mt-0.5 size-4 shrink-0', iconTone[tone])} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={cx(!!title && 'mt-0.5', 'text-foreground/90')}>{children}</div>}
      </div>
      {onClose && (
        <button type="button" aria-label="Dismiss" onClick={onClose} className="self-start text-muted hover:text-foreground">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return createPortal(
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        'm-auto max-h-[88dvh] w-[calc(100vw-2rem)] rounded-lg border border-border bg-overlay p-0 text-foreground shadow-overlay backdrop:bg-black/35',
        wide ? 'max-w-4xl' : 'max-w-lg',
      )}
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="font-semibold">{title}</h2>
            <IconButton label="Close" onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-border px-4 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>,
    document.body,
  );
}

/** `docked` sits beside the page as part of the layout; otherwise it covers the page. */
export function Drawer({ open, onClose, title, children, actions, docked, width = 'w-[min(520px,100vw)]' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; actions?: ReactNode; docked?: boolean; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const panel = (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={typeof title === 'string' ? title : 'Details'}
      className={cx('flex flex-col border-l border-border bg-overlay', docked ? 'shrink-0' : 'fixed inset-y-0 right-0 z-[600] shadow-overlay', width)}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1 font-semibold">{title}</div>
        {actions}
        <IconButton label="Close details" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">{children}</div>
    </aside>
  );
  return docked ? panel : createPortal(panel, document.body);
}

export function KeyValue({ items, className }: { items: Array<[ReactNode, ReactNode]>; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-[minmax(110px,38%)_1fr] gap-x-3 gap-y-1.5 text-sm', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? <span className="text-muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{children}</h3>
      {actions}
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="text-[1.25rem] font-semibold leading-tight">{title}</h1>
        {children && <div className="mt-1 max-w-3xl text-sm text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
