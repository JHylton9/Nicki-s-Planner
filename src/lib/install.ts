import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}
let waiting: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallPrompt | null) => {
  waiting = e;
  for (const f of listeners) f();
};

/** Chrome and Edge announce that the planner can be installed; the offer is kept for the Account screen. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    set(e as InstallPrompt);
  });
  window.addEventListener('appinstalled', () => set(null));
}
export const useInstall = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => waiting);
export const install = () => {
  void waiting?.prompt();
  set(null);
};
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches;
export const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
