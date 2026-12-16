import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { vendorMarketDays } from '@/lib/stalls';
import { PageHeader } from '@/components/dashboard/DocBits';
import { VendorMarketDays } from '@/components/stalls/VendorMarketDays';
import { LINK } from '@/components/vendor/bits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Market days',
  robots: { index: false, follow: false },
};

export default async function VendorMarketDaysPage() {
  const user = await requireOrganizer('/vendor/market-days');
  const desk = await vendorMarketDays(user);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Market days">
        Your application sets your usual days. Change any date below.
      </PageHeader>

      {desk.markets.length === 0 ? (
        <p className="py-3 text-sm text-zinc-600 dark:text-zinc-400">
          Once a market approves you, its coming days show up here.{' '}
          <Link href="/vendor/markets" className={LINK}>
            See your markets
          </Link>
        </p>
      ) : (
        desk.markets.map((entry) => <VendorMarketDays key={entry.market.id} entry={entry} vendorName={desk.vendorName} />)
      )}
    </div>
  );
}
