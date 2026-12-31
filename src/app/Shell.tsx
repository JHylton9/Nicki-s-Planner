import { CalendarCheck, CloudOff, LogOut, Menu as MenuIcon, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, Sun, X } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { SCHEMA_VERSION } from '../core/model/types.ts';
import { AddDialog } from '../components/AddDialog.tsx';
import { DetailPanel } from '../components/DetailPanel.tsx';
import { Conflicts, ConfirmDialog, ShiftDialog, Toasts } from '../components/Dialogs.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { Palette } from '../components/Palette.tsx';
import { Button, IconButton, Notice, Select, Spinner } from '../components/ui.tsx';
import { cx, plural } from '../lib/format.ts';
import { useNarrow } from '../lib/useNarrow.ts';
import { refresh, signOut, undo, usePlanner } from '../state/planner.ts';
import { sorted, useInboxCount } from '../state/selectors.ts';
import { setUi, toggleNav, toggleTheme, useUi } from '../state/ui.ts';
import { VIEWS } from './views.tsx';

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export function Shell() {
  const narrow = useNarrow();
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  const view = VIEWS.find((v) => (v.path === '/' ? pathname === '/' : pathname.startsWith(v.path)));
  const collapsed = useUi((s) => s.navCollapsed);

  useEffect(() => setNavOpen(false), [pathname]);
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
    <div className="flex h-dvh flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)]">
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2">
        <IconButton label={narrow ? 'Open menu' : collapsed ? 'Expand menu' : 'Collapse menu'} onClick={() => (narrow ? setNavOpen(true) : toggleNav())}>
          {narrow ? <MenuIcon /> : collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </IconButton>
        <span className="flex min-w-0 items-center gap-2 font-semibold">
          <CalendarCheck className="size-4 shrink-0 max-sm:hidden" aria-hidden />
          <span className="truncate">Nicki’s Planner</span>
        </span>
        <div className="flex-1" />
        <SyncStatus />
        <button type="button" onClick={() => setUi({ palette: true })} className="flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-sm text-muted hover:text-foreground sm:w-56" aria-label="Search">
          <Search className="size-4" aria-hidden />
          <span className="flex-1 text-left max-sm:hidden">Search</span>
          <kbd className="text-xs max-sm:hidden">Ctrl K</kbd>
        </button>
        <Button variant="primary" className="h-8 max-sm:w-8 max-sm:px-0" icon={<Plus className="size-4" />} aria-label="Add" title="Add (N)" onClick={() => setUi({ adding: {} })}>
          <span className="max-sm:hidden">Add</span>
        </Button>
        {!narrow && <Account />}
      </header>

      <div className="flex min-h-0 flex-1">
        {!narrow && (
          <div className={cx('flex shrink-0 flex-col border-r border-border bg-surface', collapsed ? 'w-14' : 'w-52')}>
            <Nav collapsed={collapsed} />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col">
          <Banners />
          {view?.filters && <Filters />}
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
            <Suspense fallback={<Spinner className="p-6" />}>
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
      </div>

      {narrow && navOpen && (
        <>
          <button type="button" className="fixed inset-0 z-[640] bg-black/40" aria-label="Close menu" onClick={() => setNavOpen(false)} />
          <div role="dialog" aria-label="Menu" className="fixed inset-y-0 left-0 z-[650] flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface shadow-overlay">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="font-semibold">Menu</span>
              <span className="flex">
                <Account />
                <IconButton label="Close" onClick={() => setNavOpen(false)}><X /></IconButton>
              </span>
            </div>
            <Nav collapsed={false} />
          </div>
        </>
      )}
      <Palette />
      <AddDialog />
      <ShiftDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}

function Nav({ collapsed }: { collapsed: boolean }) {
  const inbox = useInboxCount();
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col overflow-y-auto py-2">
      {(['plan', 'manage'] as const).map((group) => (
        <div key={group} className="mb-2">
          {!collapsed && <div className="eyebrow px-4 pt-2 pb-1">{group === 'plan' ? 'Plan' : 'Manage'}</div>}
          {VIEWS.filter((v) => v.group === group).map((v) => (
            <NavLink
              key={v.id} to={v.path} end={v.path === '/'} title={collapsed ? v.label : undefined} aria-label={v.label}
              className={({ isActive }) => cx('mx-2 flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm', isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-surface-secondary', collapsed && 'justify-center px-0')}
            >
              <v.icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && <span className="flex-1 truncate">{v.label}</span>}
              {!collapsed && v.id === 'inbox' && inbox > 0 && <span className="tabular text-xs opacity-80">{inbox}</span>}
            </NavLink>
          ))}
        </div>
      ))}
      {!collapsed && <div className="mt-auto px-4 py-2 text-[11px] text-muted">v{__APP_VERSION__} · schema {SCHEMA_VERSION}</div>}
    </nav>
  );
}

function Account() {
  const user = usePlanner((s) => s.user);
  const theme = useUi((s) => s.theme);
  const leave = async () => {
    const waiting = await signOut().catch(() => 0);
    if (waiting) {
      setUi({
        confirm: {
          title: 'Sign out and lose unsaved changes?', body: `${plural(waiting, 'change')} on this device could not be saved online yet. Signing out discards them.`,
          action: 'Sign out anyway', run: () => void signOut(true),
        },
      });
    }
  };
  return (
    <>
      <IconButton label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme}>{theme === 'dark' ? <Sun /> : <Moon />}</IconButton>
      <IconButton label={`Sign out ${user?.name ?? ''}`.trim()} onClick={() => void leave()}><LogOut /></IconButton>
    </>
  );
}

function SyncStatus() {
  const waiting = usePlanner((s) => Object.keys(s.sync.pending).length);
  const link = usePlanner((s) => s.link);
  const text = link === 'offline' ? (waiting ? `Offline, ${plural(waiting, 'change')} to save` : 'Offline') : waiting ? 'Saving…' : 'Saved';
  return (
    <span role="status" className={cx('flex items-center gap-1.5 px-1 text-xs whitespace-nowrap', link === 'ok' ? 'text-muted' : 'text-warning')}>
      {link !== 'ok' && <CloudOff className="size-3.5" aria-hidden />}
      <span className={cx(link === 'ok' && 'max-sm:sr-only')}>{text}</span>
    </span>
  );
}

function Banners() {
  const link = usePlanner((s) => s.link);
  return (
    <>
      {link === 'refused' && (
        <Notice tone="danger" className="m-3 mb-0" title="Some changes could not be saved online">
          They are kept on this device. Reload the page to get the latest version, then try again.
          <Button size="sm" className="ml-3" onClick={() => void refresh()}>Try again</Button>
        </Notice>
      )}
      <Conflicts />
    </>
  );
}

function Filters() {
  const { area, project } = usePlanner((s) => s.sync.items);
  const { areaId, projectId } = useUi();
  const projects = sorted(project).filter((p) => p.status !== 'done' && (!areaId || p.areaId === areaId));
  if (!Object.keys(area).length && !Object.keys(project).length) return null;
  return (
    <div role="group" aria-label="Filter" className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-1.5">
      <Select aria-label="Area" className="h-8 max-w-[45%] text-sm" value={areaId ?? ''} onChange={(e) => setUi({ areaId: e.target.value || null, projectId: null })}>
        <option value="">All areas</option>
        {sorted(area).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <Select aria-label="Project" className="h-8 max-w-[45%] text-sm" value={projectId ?? ''} onChange={(e) => setUi({ projectId: e.target.value || null })}>
        <option value="">All projects</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      {(areaId || projectId) && <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => setUi({ areaId: null, projectId: null })}>Clear</Button>}
    </div>
  );
}
