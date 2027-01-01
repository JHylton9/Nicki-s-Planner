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
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  cloneElement,
  isValidElement,
} from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/format.ts';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-foreground hover:opacity-85',
  secondary: 'bg-tint text-foreground hover:bg-tint-strong',
  ghost: 'text-foreground hover:bg-tint',
  danger: 'on-pigment bg-hot hover:opacity-85',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: ReactNode; busy?: boolean }>(
  function Button({ variant = 'secondary', size = 'md', icon, busy, className, children, disabled, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || busy}
        className={cx(
          'inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed',
          size === 'sm' ? 'h-9 px-3.5 text-sm pointer-coarse:h-11' : 'h-11 px-5',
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
        'inline-flex size-10 shrink-0 pointer-coarse:size-11 items-center justify-center rounded-md transition active:scale-[0.96] disabled:opacity-40 [&_svg]:size-[18px]',
        active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-tint-strong',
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
  const [pos, setPos] = useState<{ top: number; left: number; side: 'left' | 'bottom' | 'top'; caret: number } | null>(null);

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
    let side: 'left' | 'bottom' | 'top' = 'left';
    if (left < pad) {
      side = 'bottom';
      left = Math.min(r.right - bw, window.innerWidth - pad - bw);
      left = Math.max(pad, left);
      top = r.bottom + gap;
      if (top + bh > window.innerHeight - pad) {
        side = 'top';
        top = Math.max(pad, r.top - gap - bh);
      }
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
    const onKey = (e: globalThis.KeyboardEvent) => {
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
          'inline-flex size-9 items-center justify-center rounded-md text-muted pointer-coarse:size-11 transition-colors hover:bg-tint hover:text-foreground',
          open && 'bg-tint text-foreground',
        )}
      >
        <Info className="size-[18px]" aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={bubbleRef}
            id={id}
            role="dialog"
            aria-label={label}
            className="info-tip pointer-events-auto fixed z-[720] w-max max-w-[min(20rem,calc(100vw-1.5rem))] px-4 py-3 text-sm leading-snug"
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
          // An open dialog covers everything outside it.
          btnRef.current?.closest('dialog') ?? document.body,
        )}
    </>
  );
}

export function Card({ title, actions, children, className, eyebrow, bodyClass, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; eyebrow?: ReactNode; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={cx('flex min-w-0 flex-col rounded-xl bg-surface', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-7 sm:pt-6">
          <div className="min-w-0">
            {eyebrow && <div className="mb-1 text-sm text-muted">{eyebrow}</div>}
            {title && <h2 className="title break-words">{title}</h2>}
          </div>
          {actions && <div className="flex max-w-full flex-wrap items-center justify-end gap-1">{actions}</div>}
        </header>
      )}
      <div className={cx('min-h-0 flex-1 px-5 pb-5 sm:px-7 sm:pb-7', !title && !actions && 'pt-5 sm:pt-7', bodyClass)}>{children}</div>
    </section>
  );
}

export function Badge({ children, tone = 'neutral', className, title }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent'; className?: string; title?: string }) {
  const tones = {
    neutral: 'bg-tint text-foreground',
    success: 'on-pigment bg-(--layer-green)',
    warning: 'on-pigment bg-(--layer-gold)',
    danger: 'on-pigment bg-hot',
    info: 'on-pigment bg-(--layer-blue)',
    accent: 'bg-accent text-accent-foreground',
  };
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs leading-none font-medium whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  );
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  // The hint describes the control. It is not part of its name.
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">{label}</span>
        {hint && isValidElement<{ 'aria-describedby'?: string }>(children) ? cloneElement(children, { 'aria-describedby': id }) : children}
      </label>
      {hint && <span id={id} className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cx(
        'h-11 w-full min-w-0 rounded-md bg-tint px-3.5 text-foreground transition-colors placeholder:text-muted hover:bg-tint-strong focus:outline-2 focus:outline-focus disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx('h-11 min-w-0 appearance-none truncate rounded-md bg-tint bg-(image:--chevron) bg-[length:16px] bg-[position:right_12px_center] bg-no-repeat pr-9 pl-3.5 text-foreground transition-colors hover:bg-tint-strong focus:outline-2 focus:outline-focus disabled:opacity-50', className)}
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
    <label className={cx('flex cursor-pointer items-center gap-3 select-none pointer-coarse:min-h-11', disabled && 'opacity-50', className)}>
      <input ref={ref} type="checkbox" className="size-5 shrink-0 accent-(--accent)" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 flex-1">{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md', label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode; title?: string }>; size?: Size; label?: string }) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = (options.findIndex((o) => o.value === value) + by + options.length) % options.length;
    onChange(options[next].value);
    e.currentTarget.querySelectorAll('button')[next].focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={move} className="inline-flex max-w-full rounded-lg bg-tint p-1.5 pointer-coarse:p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-md font-medium whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-8 px-3 text-sm' : 'h-9 px-4 text-sm',
            'pointer-coarse:h-11',
            value === o.value ? 'bg-accent text-accent-foreground' : 'text-muted hover:text-foreground',
          )}
        >
          {o.label}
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

export function EmptyState({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon && <div className="text-muted [&_svg]:size-7">{icon}</div>}
      <div className="title">{title}</div>
      {children && <div className="max-w-md text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', title, children, className, onClose }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children?: ReactNode; className?: string; onClose?: () => void }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle;
  const tones = {
    info: 'bg-(--layer-blue)',
    warning: 'bg-(--layer-gold)',
    danger: 'bg-hot',
    success: 'bg-(--layer-green)',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('on-pigment flex gap-3 rounded-lg px-4 py-3.5 text-sm', tones[tone], className)}>
      <Icon className="mt-px size-[18px] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={cx(!!title && 'mt-1')}>{children}</div>}
      </div>
      {onClose && (
        <IconButton label="Dismiss" onClick={onClose} className="-my-2 -mr-2"><X /></IconButton>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onClose={() => open && onClose()}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        // At the top of a phone, so the keyboard never covers the buttons.
        'm-auto max-h-[88dvh] w-[calc(100vw-2rem)] rounded-xl bg-overlay p-0 text-foreground shadow-overlay backdrop:bg-[oklch(20%_0.02_40/0.38)] backdrop:backdrop-blur-md',
        'max-w-xl max-sm:mt-[max(1rem,env(safe-area-inset-top))]',
      )}
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <header className="flex items-start justify-between gap-3 pt-5 pr-4 pb-2 pl-6 sm:pl-7">
            <h2 id={heading} className="title pt-2.5">{title}</h2>
            <IconButton label="Close" onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-3 sm:px-7">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 px-6 pt-3 pb-6 sm:px-7">{footer}</footer>}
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
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const panel = (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={typeof title === 'string' ? title : 'Details'}
      className={cx('flex flex-col bg-overlay', docked ? 'shrink-0 overflow-hidden rounded-xl' : 'fixed inset-y-0 right-0 z-[600] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-overlay', width)}
    >
      <header className="flex items-center gap-2 pt-4 pr-4 pb-1 pl-6">
        <div className="min-w-0 flex-1 text-sm text-muted">{title}</div>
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
    <dl className={cx('grid grid-cols-[minmax(110px,38%)_1fr] gap-x-4 gap-y-2.5', className)}>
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
      <h3 className="title">{children}</h3>
      {actions}
    </div>
  );
}

export function PageHeader({ title, children, actions }: { title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-4 pb-2 sm:pt-8">
      <div className="min-w-0">
        <h1 className="headline">{title}</h1>
        {children && <div className="mt-3 max-w-xl text-muted">{children}</div>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
