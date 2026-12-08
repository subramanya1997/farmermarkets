import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FolderDown, PencilLine, Plus, Printer } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketReports } from '@/lib/marketSales';
import { usToday, formatMarketDay } from '@/lib/offeringDays';
import { rangeQuery, resolveRange } from '@/lib/salesRules';
import { buttonVariants } from '@/components/ui/button';
import { ApplicationsSection, RosterSection, SalesSection, SummarySection, TokensSection, summaryText, type CsvHref } from '@/components/reports/sections';
import { CopyButton, SalesSettingsCard } from '@/components/reports/controls';
import { cn } from '@/lib/utils';
import { saveSalesSettingsAction } from './actions';
import { RangePicker, ReportTabs, readTab } from './_shared';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Reports',
  robots: { index: false, follow: false },
};

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

export default async function MarketReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Params> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/dashboard/markets/${slug}/reports`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const today = usToday().to;
  const range = resolveRange({ range: one(query.range), from: one(query.from), to: one(query.to) }, today);
  const reports = await marketReports(user, market, range);
  if (!reports) notFound();

  const tab = readTab(one(query.tab));
  const base = `/dashboard/markets/${market.slug}/reports`;
  const csv: CsvHref = (table) => `${base}/export?table=${table}&${rangeQuery(range)}`;
  const place = [market.city, market.state].filter(Boolean).join(', ');
  const outline = cn(buttonVariants({ variant: 'outline' }), 'h-12 w-full text-base sm:h-10 sm:w-auto sm:text-sm');
  const primary = cn(buttonVariants(), 'h-12 w-full bg-green-700 text-base text-white hover:bg-green-800 sm:h-10 sm:w-auto sm:text-sm dark:bg-green-700 dark:hover:bg-green-600');

  // Listed vendors with no entry for the latest market day that has any.
  const lastDay = reports.sales.byDay.at(-1)?.day;
  const answered = new Set(reports.sales.rows.filter((row) => row.day === lastDay).map((row) => row.vendorId));
  const listed = reports.roster.filter((row) => row.status === 'approved');
  const silent = lastDay ? listed.filter((row) => !answered.has(row.vendorId)) : [];

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-5">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          <span className="sr-only">Reports for </span>
          {market.name}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{[place, `Reports for ${range.label}`].filter(Boolean).join(' · ')}</p>
      </header>

      <RangePicker base={base} tab={tab} range={range} today={today} />
      <ReportTabs base={base} tab={tab} range={range} />

      {tab === 'summary' ? (
        <>
          <SummarySection reports={reports} marketName={market.name} csv={csv} action={<CopyButton text={summaryText(reports, market.name)} />} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <a href={`${base}/export?table=all`} download className={primary}>
              <FolderDown aria-hidden="true" />
              Download everything
            </a>
            <Link href={`/print/markets/${market.slug}/reports?${rangeQuery(range)}`} target="_blank" className={outline}>
              <Printer aria-hidden="true" />
              Print view
            </Link>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Download everything gives you one zip with every table as a spreadsheet file, for all time. Your records are yours to keep.
          </p>
        </>
      ) : null}

      {tab === 'sales' ? (
        <>
          <SalesSection
            reports={reports}
            csv={csv}
            empty={
              reports.settings.enabled
                ? 'Listed vendors are asked for their total after each market day. Their numbers show up here. You can also type in a paper slip for them.'
                : 'Sales reporting is turned off. Turn it on below and listed vendors are asked after each market day.'
            }
          />
          {silent.length > 0 && lastDay ? (
            <section className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
              <p className="font-medium">
                {silent.length} of {listed.length} listed vendors have not reported {formatMarketDay(lastDay)}
              </p>
              <p className="mt-1 break-words opacity-90">{silent.map((row) => row.name).join(', ')}</p>
            </section>
          ) : null}
          {listed.length > 0 ? (
            <Link href={`${base}/enter`} className={outline}>
              <PencilLine aria-hidden="true" />
              Enter sales for a vendor
            </Link>
          ) : null}
          <SalesSettingsCard settings={reports.settings} save={saveSalesSettingsAction.bind(null, market.slug)} />
        </>
      ) : null}

      {tab === 'snap' ? (
        <>
          <Link href={`${base}/tokens`} className={primary}>
            <Plus aria-hidden="true" />
            Log a market day
          </Link>
          <TokensSection
            reports={reports}
            csv={csv}
            dayHref={(day) => `${base}/tokens?day=${day}`}
            empty="After each market day, log the SNAP dollars and tokens your booth handed out and what each vendor turned back in. You get a running balance and totals ready for your funders."
          />
        </>
      ) : null}

      {tab === 'roster' ? <RosterSection reports={reports} csv={csv} vendorHref={(id) => `/dashboard/markets/${market.slug}/vendors/${id}`} /> : null}

      {tab === 'applications' ? <ApplicationsSection reports={reports} csv={csv} /> : null}
    </div>
  );
}
