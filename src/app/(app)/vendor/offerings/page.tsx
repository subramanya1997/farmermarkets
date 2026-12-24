import type { Metadata } from 'next';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { usToday } from '@/lib/offeringDays';
import { offeringsDesk } from '@/lib/vendorOfferings';
import { MarketOfferings } from '@/components/vendor/MarketOfferings';
import { Callout, LINK, place } from '@/components/vendor/bits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'This week',
  robots: { index: false, follow: false },
};

export default async function VendorOfferingsPage() {
  const user = await requireOrganizer('/vendor/offerings');
  const desk = await offeringsDesk(user);
  const today = usToday().from;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="sr-only">This week</h1>
      {desk.public && desk.markets.length > 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Posts appear on your page and the market page.</p>
      )}

      {desk.markets.length === 0 ? (
        <p className="py-3 text-sm text-zinc-600 dark:text-zinc-400">
          You can post after market approval.{' '}
          <Link href="/vendor/markets" className={LINK}>
            See your markets
          </Link>
        </p>
      ) : null}

      {desk.markets.length > 0 && !desk.public ? (
        <Callout tone="info" title="Posts are private">
          Save posts now. To show them to shoppers,{' '}
          <Link href="/vendor/profile" className={LINK}>
            request a public page
          </Link>
          .
        </Callout>
      ) : null}

      {desk.markets.map((market) => {
        const where = place(market);
        return (
          <section key={market.id} aria-labelledby={`market-${market.id}`} className="border-t pt-4">
            <div className="mb-4">
              <h2 id={`market-${market.id}`} className="text-lg font-semibold tracking-tight break-words">
                {market.name}
              </h2>
              {where ? (
                <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                  <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                  {where}
                </p>
              ) : null}
            </div>
            <MarketOfferings
              market={{ slug: market.slug, name: market.name, days: market.days, selection: market.selection }}
              posts={market.offerings}
              lastItems={market.lastItems}
              serverToday={market.marketToday ?? today}
            />
          </section>
        );
      })}
    </div>
  );
}
