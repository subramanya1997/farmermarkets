import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChartColumn, Eye, Info, LayoutDashboard, LayoutGrid, LifeBuoy, Mail, PencilLine, Plus, Settings, Store, Upload, UserCog, Users } from 'lucide-react';
import { isAdmin, organizerPreviewMarket, requireOrganizer } from '@/lib/organizer';
import { getVendorForUser } from '@/lib/vendors';
import { Button } from '@/components/ui/button';
import { endOrganizerPreviewAction } from './actions';
import { DashboardShell, type DashboardArea, type DashboardNavGroup, type DashboardNavItem } from '@/components/dashboard/DashboardShell';
import { cachedOrganizerOverview } from './_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Organizer dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireOrganizer('/dashboard');
  const [markets, preview, vendor] = await Promise.all([
    cachedOrganizerOverview(user),
    organizerPreviewMarket(user),
    getVendorForUser(user.id),
  ]);
  // On a phone the tab bar holds the two places an organizer with one market
  // works in; with several markets they are picked from the home screen.
  const single = markets.length === 1;
  const waiting = markets.filter((summary) => summary.vendorsWaiting > 0 && summary.role !== 'helper');
  const waitingTotal = waiting.reduce((sum, summary) => sum + summary.vendorsWaiting, 0);

  const groups: DashboardNavGroup[] = [
    {
      items: [
        { href: '/dashboard', label: 'Overview', icon: <LayoutDashboard />, exact: true, tab: 'Home' },
        { href: '/dashboard/claim', label: 'Claim a market', icon: <Plus />, tab: markets.length === 0 ? 'Claim' : undefined },
      ],
    },
    // One group per market, so each market is listed once with its two desks under it.
    ...markets.map(({ market, pending, awaitingClaim, vendorsWaiting, role }) => ({
      label: market.name,
      items: [
        {
          href: `/dashboard/markets/${market.slug}`,
          // A helper looks at the market; everyone else edits its listing.
          label: role === 'helper' ? 'Market' : 'Listing',
          icon: role === 'helper' ? <Store /> : <PencilLine />,
          // The vendor desk below is its own entry, so only the market home and its updates light this one.
          exact: true,
          also: [`/dashboard/markets/${market.slug}/updates`],
          dot: pending && role !== 'helper' ? 'Update waiting for review' : undefined,
          tab: single ? (role === 'helper' ? 'Market' : 'Listing') : undefined,
        },
        // A claimant gets the vendor desk once the claim is approved.
        // A helper's one daily tool is check-in, which lives on the Stalls screen.
        ...(!awaitingClaim && role === 'helper'
          ? [{ href: `/dashboard/markets/${market.slug}/stalls`, label: 'Check in', icon: <LayoutGrid />, tab: single ? 'Check in' : undefined }]
          : []),
        ...(awaitingClaim || role === 'helper'
          ? []
          : [
              {
                href: `/dashboard/markets/${market.slug}/vendors`,
                label: 'Vendors',
                also: [`/dashboard/markets/${market.slug}/season`],
                icon: <Users />,
                count: vendorsWaiting || undefined,
                tab: single ? 'Vendors' : undefined,
              },
              {
                href: `/dashboard/markets/${market.slug}/stalls`,
                label: 'Stalls',
                icon: <LayoutGrid />,
                tab: single ? 'Stalls' : undefined,
              },
              {
                href: `/dashboard/markets/${market.slug}/messages`,
                label: 'Messages',
                icon: <Mail />,
                tab: single ? 'Messages' : undefined,
              },
              { href: `/dashboard/markets/${market.slug}/reports`, label: 'Reports', icon: <ChartColumn /> },
              { href: `/dashboard/markets/${market.slug}/roster`, label: 'Import vendors', icon: <Upload /> },
            ]),
        // Everyone on the team can see who else is on it. An admin previewing has no role.
        // On a phone the tab bar shows the first four tabs. Team is a tab only for a
        // helper, who has little else; owners and managers reach it under More, so
        // the fourth tab stays free for a daily tool.
        ...(role
          ? [{ href: `/dashboard/markets/${market.slug}/team`, label: 'Team', icon: <UserCog />, tab: single && role === 'helper' ? 'Team' : undefined }]
          : []),
      ],
    })),
  ];

  const footer: DashboardNavItem[] = [
    { href: '/dashboard/settings', label: 'Settings', icon: <Settings />, also: ['/dashboard/account'] },
    { href: '/dashboard/help', label: 'Help', icon: <LifeBuoy /> },
    { href: '/dashboard/about', label: 'About', icon: <Info /> },
  ];

  const areas: DashboardArea[] = [
    { href: '/dashboard', label: 'Organizer', current: true },
    // An account can run a market and sell at markets too.
    ...(vendor ? [{ href: '/vendor', label: 'Vendor' }] : []),
    ...(isAdmin(user) ? [{ href: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <DashboardShell
      title="Organizer"
      groups={groups}
      footer={footer}
      areas={areas}
      user={{ name: user.name, email: user.email }}
      settingsHref="/dashboard/settings"
      helpHref="/dashboard/help"
      mobileLink={
        // With one market the Vendors tab already carries the count.
        waitingTotal > 0 && !single
          ? {
              href: waiting.length > 1 ? '/dashboard?market=@waiting' : `/dashboard/markets/${waiting[0].market.slug}/vendors`,
              label: `${waitingTotal} waiting`,
              ariaLabel: `${waitingTotal} waiting ${waitingTotal === 1 ? 'application' : 'applications'}`,
              icon: <Users />,
            }
          : undefined
      }
    >
      {preview ? (
        <div className="mb-6 flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 sm:flex-row sm:items-center sm:justify-between dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
          <p className="flex items-start gap-2">
            <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">Previewing as the organizer of {preview.name}.</span> This is what they see once their claim is
              approved. Anything you send here goes to your review queue.
            </span>
          </p>
          <form action={endOrganizerPreviewAction.bind(null, preview.slug)} className="shrink-0">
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
