import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketVendorDesk } from '@/lib/vendors';
import { getSalesSettings, vendorSalesAtMarket } from '@/lib/marketSales';
import { addDays, usToday } from '@/lib/offeringDays';
import { MAX_DAYS_BACK, pastMarketDays, sellingWeekdays } from '@/lib/salesRules';
import { SalesPanel } from '@/components/sales/SalesPanel';
import { Empty } from '@/components/reports/sections';
import { saveSalesForVendorAction } from '../actions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Enter sales for a vendor',
  robots: { index: false, follow: false },
};

const ALL_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export default async function EnterSalesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ vendor?: string | string[] }> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/dashboard/markets/${slug}/reports/enter`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const desk = await marketVendorDesk(user, market);
  if (!desk) notFound();
  const base = `/dashboard/markets/${market.slug}/reports`;
  const listed = desk.applications.filter((row) => row.status === 'approved').sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
  const wanted = typeof query.vendor === 'string' ? query.vendor : '';
  const chosen = listed.find((row) => row.vendor.id === wanted);
  const today = usToday().to;

  const back = (
    <Link href={chosen ? `${base}/enter` : `${base}?tab=sales`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-green-700 hover:underline dark:text-green-400">
      <ChevronLeft aria-hidden="true" className="size-4" />
      {chosen ? 'All vendors' : 'Sales report'}
    </Link>
  );

  if (!chosen) {
    return (
      <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-5">
        {back}
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Enter sales for a vendor</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">For vendors who hand you a paper slip. They see the entry in their own account and can fix it.</p>
        </header>
        {listed.length === 0 ? (
          <Empty title="No listed vendors yet">Approve a vendor first, then you can enter their sales here.</Empty>
        ) : (
          <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {listed.map((row) => (
              <li key={row.id}>
                <Link href={`${base}/enter?vendor=${row.vendor.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm font-medium break-words text-zinc-900 hover:bg-zinc-50 dark:text-zinc-50 dark:hover:bg-zinc-800/60">
                  {row.vendor.name}
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const [rows, settings] = await Promise.all([vendorSalesAtMarket(user, market, chosen.vendor.id), getSalesSettings(market.id)]);
  if (!rows) notFound();
  const weekdays = sellingWeekdays(chosen.days, rows.map((row) => row.day));
  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-5">
      {back}
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{chosen.vendor.name}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Sales at {market.name}. The vendor sees what you enter and can fix it.</p>
      </header>
      <SalesPanel
        key={chosen.vendor.id}
        marketName={market.name}
        splits={settings.splits}
        dayChoices={pastMarketDays(today, weekdays.length ? weekdays : ALL_DAYS, weekdays.length ? 4 : 3)}
        today={today}
        minDay={addDays(today, -MAX_DAYS_BACK)}
        reports={rows.map((row) => ({
          id: row.id,
          day: row.day,
          absent: row.absent,
          totalCents: row.totalCents,
          cashCents: row.cashCents,
          cardCents: row.cardCents,
          snapCents: row.snapCents,
          tokenCents: row.tokenCents,
          incentiveCents: row.incentiveCents,
          note: row.note,
          byMarket: row.source === 'organizer',
        }))}
        canEnter
        save={saveSalesForVendorAction.bind(null, market.slug, chosen.vendor.id)}
      />
    </div>
  );
}
