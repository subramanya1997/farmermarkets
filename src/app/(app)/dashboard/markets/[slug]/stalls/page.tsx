import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { stallDesk } from '@/lib/stalls';
import { stallCount } from '@/lib/stallRules';
import { StallDesk } from '@/components/stalls/StallDesk';
import { readStallTab } from '@/components/stalls/tabs';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Stalls',
  robots: { index: false, follow: false },
};

export default async function StallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { slug } = await params;
  const { tab } = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/stalls`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  // The market's team: owners and managers get everything, helpers get check-in.
  const desk = await stallDesk(user, market);
  if (!desk) notFound();
  const place = [market.city, market.state].filter(Boolean).join(', ');

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-5">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words">
            <span className="sr-only">Stalls at </span>
            {market.name}
          </h1>
          {place ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{place}</p> : null}
        </div>
        {stallCount(desk.layout) > 0 ? (
          <a
            href={`/markets/${market.slug}#stall-map`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 text-sm font-medium text-green-700 hover:underline dark:text-green-400"
          >
            See the public stall map
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        ) : null}
      </header>
      <StallDesk slug={market.slug} desk={desk} initialTab={readStallTab(tab)} />
    </div>
  );
}
