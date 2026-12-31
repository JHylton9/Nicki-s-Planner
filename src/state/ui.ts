import { create } from 'zustand';
import type { Shift } from '../core/plan/tasks.ts';
import type { Kind } from '../core/model/types.ts';

export interface Selection {
  kind: Kind;
  id: string;
  /** For one date of a repeating event. */
  at?: string;
}
export interface Toast {
  id: number;
  text: string;
  tone?: 'danger';
  action?: { label: string; run: () => void };
}
export interface Confirm {
  title: string;
  body: string;
  action: string;
  run: () => void;
}
interface UiStore {
  theme: 'dark' | 'light';
  navCollapsed: boolean;
  areaId: string | null;
  projectId: string | null;
  selection: Selection | null;
  toasts: Toast[];
  confirm: Confirm | null;
  shift: { title: string; shifts: Shift[] } | null;
  palette: boolean;
  /** The quick-add box, with any day or project it should start from. */
  adding: { when?: string; at?: string; projectId?: string; areaId?: string; event?: boolean } | null;
}

export const useUi = create<UiStore>(() => ({
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  navCollapsed: localStorage.getItem('planner.nav') === 'collapsed',
  areaId: null, projectId: null, selection: null, toasts: [], confirm: null, shift: null, palette: false, adding: null,
}));
const { setState: set, getState: get } = useUi;

export const setUi = set;
export const select = (selection: Selection | null) => set({ selection });

let nextToast = 0;
export function toast(t: Omit<Toast, 'id'>) {
  const id = ++nextToast;
  set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
  setTimeout(() => dismiss(id), t.action || t.tone ? 8000 : 3000);
}
export const dismiss = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

export function toggleTheme() {
  const theme = get().theme === 'dark' ? 'light' : 'dark';
  const apply = () => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('planner.theme', theme);
    set({ theme });
  };
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply);
  else apply();
}
export function toggleNav() {
  const navCollapsed = !get().navCollapsed;
  localStorage.setItem('planner.nav', navCollapsed ? 'collapsed' : 'open');
  set({ navCollapsed });
}
