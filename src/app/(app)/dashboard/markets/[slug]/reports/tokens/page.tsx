import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketVendorDesk } from '@/lib/vendors';
import { tokenDay } from '@/lib/marketSales';
import { addDays, formatMarketDay, isoDay, usToday } from '@/lib/offeringDays';
import { MAX_DAYS_BACK, reportableDay } from '@/lib/salesRules';
import { TokenDayForm } from '@/components/reports/TokenDayForm';
import { saveTokenDayAction } from '../actions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'SNAP and token log',
  robots: { index: false, follow: false },
};

export default async function TokenDayPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ day?: string | string[] }> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/dashboard/markets/${slug}/reports/tokens`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const today = usToday();
  const asked = isoDay(typeof query.day === 'string' ? query.day : '');
  const day = asked && reportableDay(asked, today) ? asked : today.to;
  const desk = await marketVendorDesk(user, market);
  if (!desk) notFound();
  const listed = desk.applications.filter((row) => row.status === 'approved').map((row) => ({ vendorId: row.vendor.id, vendorName: row.vendor.name }));
  const view = await tokenDay(user, market, day, listed);
  if (!view) notFound();
  const base = `/dashboard/markets/${market.slug}/reports`;

  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-5">
      <Link href={`${base}?tab=snap`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-green-700 hover:underline dark:text-green-400">
        <ChevronLeft aria-hidden="true" className="size-4" />
        SNAP report
      </Link>
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{formatMarketDay(day)} at the booth</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{market.name}. A record for your funders: no money moves through this site.</p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
          Market day
          <input
            type="date"
            name="day"
            defaultValue={day}
            min={addDays(today.to, -MAX_DAYS_BACK)}
            max={today.to}
            required
            className="h-12 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <button type="submit" className="h-12 rounded-md border border-zinc-300 bg-white px-5 text-base font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
          Open day
        </button>
      </form>

      <TokenDayForm
        key={day}
        day={day}
        issues={view.issues}
        redemptions={view.redemptions}
        vendors={view.vendors}
        openingCents={view.openingCents}
        save={saveTokenDayAction.bind(null, market.slug)}
        doneHref={`${base}?tab=snap`}
      />
    </div>
  );
}
