import { CloudOff, Moon, Plus, Search, Sun } from 'lucide-react';
import { Suspense, useEffect, useRef } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { AddDialog } from '../components/AddDialog.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { DetailPanel } from '../components/DetailPanel.tsx';
import { Conflicts, ConfirmDialog, ShiftDialog, Toasts } from '../components/Dialogs.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { Logo } from '../components/Logo.tsx';
import { Palette } from '../components/Palette.tsx';
import { Button, IconButton, Notice, Spinner } from '../components/ui.tsx';
import { cx, plural } from '../lib/format.ts';
import { useNarrow, useRoomy } from '../lib/useNarrow.ts';
import { useProfile } from '../state/profile.ts';
import { refresh, undo, usePlanner } from '../state/planner.ts';
import { useInboxCount } from '../state/selectors.ts';
import { setUi, toggleTheme, useUi } from '../state/ui.ts';
import { VIEWS } from './views.tsx';

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
const PLAN = VIEWS.filter((v) => v.group === 'plan');
const MANAGE = VIEWS.filter((v) => v.group === 'manage');

/** Content fills the window and scrolls under the floating bar and, on a phone, the dock. */
export function Shell() {
  const narrow = useNarrow();
  const { pathname } = useLocation();
  const roomy = useRoomy();
  const docked = useUi((u) => !!u.selection) && roomy;
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => void scroller.current?.scrollTo(0, 0), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setUi({ palette: true });
      } else if (typing(e.target) || document.querySelector('dialog[open]')) return;
      else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (e.key === 'n' && !mod && !e.altKey) {
        e.preventDefault();
        setUi({ adding: {} });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="relative flex h-dvh overflow-hidden bg-background [--dock:0px] [--edge:clamp(1rem,0.2rem+2.4vw,2rem)] max-[899px]:[--bar:calc(4.75rem+env(safe-area-inset-top))] max-[899px]:[--dock:calc(5.75rem+env(safe-area-inset-bottom))] min-[900px]:[--bar:5.75rem]">
      <main className={cx('relative min-w-0 flex-1', docked && '[--edge-end:0.75rem]')}>
        <div ref={scroller} className="@container/main absolute inset-0 overflow-x-hidden overflow-y-auto pt-(--bar) pb-(--dock)">
          <Banners />
          <Suspense fallback={<Spinner className="p-8" />}>
            <Routes>
              {VIEWS.map((v) => (
                <Route key={v.id} path={v.path} element={<ErrorBoundary key={v.id}><v.component /></ErrorBoundary>} />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </main>
      <DetailPanel />
      <div aria-hidden className="glass-fade pointer-events-none absolute inset-x-0 top-0 z-40 h-[calc(var(--bar)+0.5rem)]" />
      {narrow ? <PhoneBars /> : <Bar />}
      <Palette />
      <AddDialog />
      <ShiftDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}

function Bar() {
  const inbox = useInboxCount();
  return (
    <header className="absolute inset-x-0 top-0 z-50 flex items-center gap-3 px-(--edge) pt-4">
      <nav aria-label="Main" className="glass flex min-w-0 items-center rounded-lg p-1.5">
        <Logo className="pr-5 pl-3 text-2xl max-[1040px]:hidden" />
        {PLAN.map((v) => (
          <NavLink key={v.id} to={v.path} end={v.path === '/'} aria-label={v.label} className={({ isActive }) => cx('flex h-11 items-center rounded-md px-4 font-medium transition-colors', isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-tint')}>
            {v.label}
            {v.id === 'inbox' && inbox > 0 && <sup className="ml-1 text-[11px] leading-none">{inbox}</sup>}
          </NavLink>
        ))}
      </nav>
      <div className="flex-1" />
      <div className="glass flex shrink-0 items-center rounded-lg p-1.5">
        <SyncStatus />
        <button type="button" onClick={() => setUi({ palette: true })} aria-label="Search" title="Search (Ctrl K)" className="flex h-11 items-center gap-2.5 rounded-md px-3.5 font-medium transition-colors hover:bg-tint">
          <Search className="size-[18px]" aria-hidden /><span className="max-[1100px]:hidden">Search</span>
        </button>
        <ThemeButton className="size-11" />
        <ManageLinks className="size-11" />
      </div>
      <Button variant="primary" className="h-14! rounded-lg! px-6!" icon={<Plus className="size-5" />} aria-label="Add" title="Add (N)" onClick={() => setUi({ adding: {} })}>Add</Button>
    </header>
  );
}

function PhoneBars() {
  const inbox = useInboxCount();
  return (
    <>
      <header className="glass absolute inset-x-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-50 flex h-14 items-center rounded-lg pr-1.5 pl-4">
        <span className="min-w-0 flex-1"><Logo className="text-2xl" /></span>
        <IconButton className="size-11" label="Search" onClick={() => setUi({ palette: true })}><Search /></IconButton>
        <ThemeButton className="size-11" />
        <ManageLinks className="size-11" />
      </header>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <SyncStatus />
        <div className="pointer-events-auto flex w-full max-w-md gap-2">
          <nav aria-label="Main" className="glass grid min-w-0 flex-1 grid-cols-5 rounded-xl p-1.5">
            {PLAN.map((v) => (
              <NavLink key={v.id} to={v.path} end={v.path === '/'} aria-label={v.label} className={({ isActive }) => cx('relative flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-[20px] text-[11px] leading-none font-medium transition-colors', isActive && 'bg-accent text-accent-foreground')}>
                <v.icon className="size-5" aria-hidden />
                {v.label}
                {v.id === 'inbox' && inbox > 0 && <span className="on-pigment absolute top-1.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-(--layer-gold) px-1 text-[10px]">{inbox}</span>}
              </NavLink>
            ))}
          </nav>
          <button type="button" aria-label="Add" onClick={() => setUi({ adding: {} })} className="grid w-17 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition active:scale-[0.96]"><Plus className="size-6" aria-hidden /></button>
        </div>
      </div>
    </>
  );
}

const ManageLinks = ({ className }: { className: string }) => {
  const photo = useProfile((s) => !!s.profile?.avatar);
  return (
    <nav aria-label="Manage" className="flex">
      {MANAGE.map((v) => (
        <NavLink key={v.id} to={v.path} aria-label={v.label} title={v.label} className={({ isActive }) => cx('grid place-items-center rounded-md transition-colors', isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-tint', className)}>
          {v.id === 'account' && photo ? <Avatar className="size-7" /> : <v.icon className="size-[18px]" aria-hidden />}
        </NavLink>
      ))}
    </nav>
  );
};

function ThemeButton({ className }: { className: string }) {
  const theme = useUi((s) => s.theme);
  return <IconButton className={className} label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme}>{theme === 'dark' ? <Sun /> : <Moon />}</IconButton>;
}

function SyncStatus() {
  const waiting = usePlanner((s) => Object.keys(s.sync.pending).length);
  const online = usePlanner((s) => s.online);
  const text = !online ? (waiting ? `Offline, ${plural(waiting, 'change')} to save` : 'Offline') : waiting ? 'Saving…' : 'Saved';
  return (
    <span role="status" className={cx('flex items-center gap-2 text-sm whitespace-nowrap', online ? 'px-3 max-[899px]:sr-only' : 'on-pigment rounded-md bg-(--layer-gold) px-3 py-2 font-medium')}>
      {!online && <CloudOff className="size-4" aria-hidden />}
      {text}
    </span>
  );
}

function Banners() {
  const { refused, recovery } = usePlanner();
  const { pathname } = useLocation();
  return (
    <>
      {refused && (
        <Notice tone="danger" className="relative z-10 mx-(--edge) mb-4" title={refused === 'full' ? 'Your account is full' : 'Some changes could not be saved online'}>
          {refused === 'full' ? 'New changes are kept on this device only. Delete a calendar or some old items to make room.' : 'They are kept on this device. Reload the page to get the latest version, then try again.'}
          <Button size="sm" className="ml-3" onClick={() => void refresh()}>Try again</Button>
        </Notice>
      )}
      {!recovery && pathname !== '/account' && (
        <Notice tone="warning" className="relative z-10 mx-(--edge) mb-4" title="Get a recovery code">
          It is the only way back in if you forget your password. <Link to="/account" className="font-medium underline underline-offset-2">Open Account</Link>
        </Notice>
      )}
      <Conflicts />
    </>
  );
}
