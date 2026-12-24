import { Suspense, type ReactNode } from 'react';
import { NotificationBell } from './NotificationBell';
import { DashboardSidebar, DashboardTabBar, DashboardTopBar, type DashboardNavProps } from './DashboardNav';

export type { DashboardArea, DashboardNavGroup, DashboardNavItem, DashboardNavProps } from './DashboardNav';

/**
 * The frame the dashboards share: a quiet grey sidebar and a flat white page
 * beside it, with a slim breadcrumb bar on top. The page is not a raised
 * panel, so the bordered sections inside it are the only cards on screen. The
 * page scrolls on its own, so the sidebar and bar stay put. On phones the
 * main pages are tabs along the bottom, and the sidebar opens as a sheet from
 * the last tab. The root layout adds nothing around it.
 *
 * The shell adds the notification bell itself, so every area gets it without
 * its layout passing anything: it reads the signed-in account's own list
 * (src/lib/notify.ts) and streams in after the page.
 */
export function DashboardShell({ children, ...nav }: DashboardNavProps & { children: ReactNode }) {
  return (
    <div className="flex h-dvh overflow-hidden bg-zinc-100 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <DashboardSidebar {...nav} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white lg:border-l dark:bg-zinc-900">
        <DashboardTopBar
          {...nav}
          bell={
            <Suspense fallback={null}>
              <NotificationBell />
            </Suspense>
          }
        />
        <main className="market-controls flex-1 overflow-y-auto overscroll-contain">
          <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</div>
        </main>
        <DashboardTabBar {...nav} />
      </div>
    </div>
  );
}
