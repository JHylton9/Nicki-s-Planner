import { CalendarDays, FolderKanban, GanttChart, Inbox, Settings2, Sun, type LucideIcon } from 'lucide-react';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

interface ViewDefinition {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  group: 'plan' | 'manage';
  /** Shows the area and project filter above the view. */
  filters: boolean;
  component: LazyExoticComponent<ComponentType>;
}

/** Adding a screen is one entry here: navigation, routing and filters follow. */
export const VIEWS: ViewDefinition[] = [
  { id: 'today', path: '/', label: 'Today', icon: Sun, group: 'plan', filters: true, component: lazy(() => import('../views/Today.tsx')) },
  { id: 'calendar', path: '/calendar', label: 'Calendar', icon: CalendarDays, group: 'plan', filters: true, component: lazy(() => import('../views/Calendar.tsx')) },
  { id: 'projects', path: '/projects', label: 'Projects', icon: FolderKanban, group: 'plan', filters: false, component: lazy(() => import('../views/Projects.tsx')) },
  { id: 'timeline', path: '/timeline', label: 'Timeline', icon: GanttChart, group: 'plan', filters: true, component: lazy(() => import('../views/Timeline.tsx')) },
  { id: 'inbox', path: '/inbox', label: 'Inbox', icon: Inbox, group: 'plan', filters: false, component: lazy(() => import('../views/Inbox.tsx')) },
  { id: 'data', path: '/data', label: 'Calendars and data', icon: Settings2, group: 'manage', filters: false, component: lazy(() => import('../views/Data.tsx')) },
];
