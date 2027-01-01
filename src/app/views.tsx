import { CalendarDays, FolderKanban, GanttChart, Inbox, Settings2, Sun, UserRound, type LucideIcon } from 'lucide-react';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

interface ViewDefinition {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  group: 'plan' | 'manage';
  component: LazyExoticComponent<ComponentType>;
}

/** Adding a screen is one entry here: navigation and routing follow. */
export const VIEWS: ViewDefinition[] = [
  { id: 'today', path: '/', label: 'Today', icon: Sun, group: 'plan', component: lazy(() => import('../views/Today.tsx')) },
  { id: 'calendar', path: '/calendar', label: 'Calendar', icon: CalendarDays, group: 'plan', component: lazy(() => import('../views/Calendar.tsx')) },
  { id: 'projects', path: '/projects', label: 'Projects', icon: FolderKanban, group: 'plan', component: lazy(() => import('../views/Projects.tsx')) },
  { id: 'timeline', path: '/timeline', label: 'Timeline', icon: GanttChart, group: 'plan', component: lazy(() => import('../views/Timeline.tsx')) },
  { id: 'inbox', path: '/inbox', label: 'Inbox', icon: Inbox, group: 'plan', component: lazy(() => import('../views/Inbox.tsx')) },
  { id: 'data', path: '/data', label: 'Calendars and backup', icon: Settings2, group: 'manage', component: lazy(() => import('../views/Data.tsx')) },
  { id: 'account', path: '/account', label: 'Account', icon: UserRound, group: 'manage', component: lazy(() => import('../views/Account.tsx')) },
];
