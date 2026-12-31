import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { listenForInstall } from './lib/install.ts';
import { boot } from './state/planner.ts';
import './styles/theme.css';

listenForInstall();
if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js').catch(() => {});
void boot();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
