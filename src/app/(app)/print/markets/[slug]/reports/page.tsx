import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketReports } from '@/lib/marketSales';
import { usToday } from '@/lib/offeringDays';
import { formatDay, rangeQuery, resolveRange } from '@/lib/salesRules';
import { ApplicationsSection, RosterSection, SalesSection, SummarySection, TokensSection } from '@/components/reports/sections';
import { PrintButton } from '@/components/reports/controls';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Market report',
  robots: { index: false, follow: false },
};

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

/**
 * Every report on one plain page, for printing or saving as a PDF. It sits
 * outside the dashboard frame (which scrolls inside a fixed-height panel and
 * would print one screen), and checks the session and the market itself.
 */
export default async function PrintReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Params> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/print/markets/${slug}/reports`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const today = usToday().to;
  const range = resolveRange({ range: one(query.range), from: one(query.from), to: one(query.to) }, today);
  const reports = await marketReports(user, market, range);
  if (!reports) notFound();
  const place = [market.city, market.state].filter(Boolean).join(', ');
  const heading = 'mt-8 mb-3 border-b border-zinc-300 pb-1 text-lg font-semibold tracking-tight break-after-avoid';

  return (
    <div className="min-h-dvh bg-white text-zinc-900">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/dashboard/markets/${market.slug}/reports?${rangeQuery(range)}`} className="inline-flex min-h-11 items-center text-sm font-medium text-green-700 underline underline-offset-2">
            Back to reports
          </Link>
          <PrintButton />
        </div>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight break-words">{market.name}</h1>
          <p className="text-sm text-zinc-600">
            {[place, `Report for ${range.label}`, `Printed ${formatDay(today)}`].filter(Boolean).join(' · ')}
          </p>
        </header>
        <h2 className={heading}>Season summary</h2>
        <SummarySection reports={reports} marketName={market.name} />
        <h2 className={heading}>Sales</h2>
        <SalesSection reports={reports} />
        <h2 className={heading}>SNAP and tokens</h2>
        <TokensSection reports={reports} />
        <h2 className={heading}>Vendor roster</h2>
        <RosterSection reports={reports} />
        <h2 className={heading}>Applications</h2>
        <ApplicationsSection reports={reports} />
        <p className="mt-8 text-xs text-zinc-500">Vendor sales are private to each vendor and to the market. Please share this page with care.</p>
      </div>
    </div>
  );
}
