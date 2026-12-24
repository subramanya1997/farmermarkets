import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CalendarCheck, Eye, FileText, Footprints, LayoutDashboard, Mail, MapPin, Receipt, Settings, Carrot, Store } from 'lucide-react';
import { isAdmin, managedMarketIds, requireOrganizer } from '@/lib/organizer';
import { vendorPreview } from '@/lib/vendors';
import { listedNow } from '@/lib/vendorDashboard';
import { Button } from '@/components/ui/button';
import { endVendorPreviewAction } from './actions';
import { DashboardShell, type DashboardArea, type DashboardNavGroup, type DashboardNavItem } from '@/components/dashboard/DashboardShell';
import { cachedVendorOverview, actionHref, needsAction, vendorUnread } from './_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor',
  robots: { index: false, follow: false },
};

export default async function VendorLayout({ children }: { children: ReactNode }) {
  const user = await requireOrganizer('/vendor');
  const admin = isAdmin(user);
  const [overview, managed, preview, unread] = await Promise.all([
    cachedVendorOverview(user),
    admin ? Promise.resolve([]) : managedMarketIds(user.id),
    vendorPreview(user),
    vendorUnread(user),
  ]);
  const tasks = overview.applications.filter(needsAction);
  const attention = tasks.length;
  const asked = overview.applications.some(
    (application) => !application.past && application.progress.active > 0 && ['pending', 'approved', 'waitlisted'].includes(application.status),
  );
  const listed = overview.applications.some(listedNow);

  const groups: DashboardNavGroup[] = [
    {
      items: [
        { href: '/vendor', label: 'Home', icon: <LayoutDashboard />, exact: true, tab: 'Home' },
        { href: '/vendor/profile', label: 'Profile', icon: <Store />, tab: listed ? undefined : 'Profile' },
        { href: '/vendor/markets', label: 'Markets', icon: <MapPin />, count: attention, tab: 'Markets' },
        ...(listed ? [{ href: '/vendor/offerings', label: 'This week', icon: <Carrot />, tab: 'Week' }] : []),
        ...(listed ? [{ href: '/vendor/market-days', label: 'Market days', icon: <CalendarCheck />, tab: 'Days' }] : []),
        // Messages from markets: shown once the vendor has applied anywhere, so there is somewhere for them to land.
        ...(overview.applications.length > 0 || unread > 0
          ? [{ href: '/vendor/messages', label: 'Messages', icon: <Mail />, count: unread || undefined }]
          : []),
        ...(overview.applications.some((a) => listedNow(a) || a.past || a.status === 'withdrawn')
          ? [{ href: '/vendor/sales', label: 'Sales', icon: <Receipt /> }]
          : []),
        ...(overview.publicPath ? [{ href: '/vendor/footprint', label: 'Reach & QR code', icon: <Footprints /> }] : []),
        ...(asked || overview.documents.length > 0 ? [{ href: '/vendor/documents', label: 'Documents', icon: <FileText />, tab: 'Documents' }] : []),
      ],
    },
  ];

  const footer: DashboardNavItem[] = [{ href: '/vendor/settings', label: 'Settings', icon: <Settings /> }];

  const areas: DashboardArea[] = [{ href: '/vendor', label: 'Vendor', current: true }];
  if (admin || managed.length > 0) areas.push({ href: '/dashboard', label: 'Organizer' });
  if (admin) areas.push({ href: '/admin', label: 'Admin' });

  return (
    <DashboardShell
      title="Vendor"
      groups={groups}
      footer={footer}
      areas={areas}
      user={{ name: user.name, email: user.email }}
      settingsHref="/vendor/settings"
      helpHref="/for-vendors"
      mobileLink={
        attention > 0
          ? { href: attention === 1 ? actionHref(tasks[0]) : '/vendor/markets?tab=applications', label: `${attention} to finish`, icon: <FileText /> }
          : unread > 0
            ? { href: '/vendor/messages', label: `${unread} new`, icon: <Mail /> }
            : undefined
      }
    >
      {preview ? (
        <div className="mb-6 flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 sm:flex-row sm:items-center sm:justify-between dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
          <p className="flex items-start gap-2">
            <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">Previewing as {preview.label}.</span>{' '}
              {preview.vendor ? 'This is their vendor desk.' : 'This is the first screen a vendor sees.'} Nothing you do here is saved.
            </span>
          </p>
          <form action={endVendorPreviewAction} className="shrink-0">
            <Button
              type="submit"
              variant="outline"
              className="w-full border-sky-300 bg-white hover:bg-sky-100 sm:w-auto dark:border-sky-800 dark:bg-sky-950 dark:hover:bg-sky-900"
            >
              Exit preview
            </Button>
          </form>
        </div>
      ) : null}
      {children}
    </DashboardShell>
  );
}
