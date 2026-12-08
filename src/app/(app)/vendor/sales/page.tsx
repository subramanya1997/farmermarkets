import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { vendorPreview } from '@/lib/vendors';
import { PageHeader } from '@/components/dashboard/DocBits';
import { Callout, LINK, place } from '@/components/vendor/bits';
import { SalesPanel } from '@/components/sales/SalesPanel';
import { BarChart } from '@/components/sales/charts';
import { addDays, formatMarketDay } from '@/lib/offeringDays';
import { MAX_DAYS_BACK, formatMoney, plural } from '@/lib/salesRules';
import { cn } from '@/lib/utils';
import { deleteSalesReportAction, saveSalesReportAction } from './actions';
import { vendorSalesDesk, type SalesMarketDesk } from './_lib/desk';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sales',
  robots: { index: false, follow: false },
};

const TAB =
  'inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700';

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 shadow-xs sm:p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight break-words text-zinc-900 tabular-nums sm:text-2xl dark:text-zinc-50">{value}</p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
    </div>
  );
}

function History({ desk, today }: { desk: SalesMarketDesk; today: string }) {
  const year = today.slice(0, 4);
  const sold = desk.reports.filter((report) => !report.absent);
  const thisYear = sold.filter((report) => report.day.startsWith(year));
  if (sold.length === 0) return null;
  const total = thisYear.reduce((sum, report) => sum + report.totalCents, 0);
  const best = thisYear.reduce((top, report) => Math.max(top, report.totalCents), 0);
  // The last twelve market days with sales, oldest first.
  const points = sold
    .slice(0, 12)
    .reverse()
    .map((report) => ({ key: report.day, label: formatMarketDay(report.day), value: report.totalCents, display: formatMoney(report.totalCents) }));
  return (
    <section aria-label="Your sales so far" className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label={`${year} so far`} value={formatMoney(total)} hint={plural(thisYear.length, 'market day', 'market days')} />
        <Stat label="Average" value={formatMoney(thisYear.length ? Math.round(total / thisYear.length / 100) * 100 : 0)} hint="Per market day" />
        <Stat label="Best day" value={formatMoney(best)} hint={`In ${year}`} />
      </div>
      {points.length > 1 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <BarChart title="Sales per market day" unit="Sales" points={points} summary={`Last ${plural(points.length, 'entry', 'entries')}`} />
        </div>
      ) : null}
    </section>
  );
}

export default async function VendorSalesPage({ searchParams }: { searchParams: Promise<{ market?: string | string[]; day?: string | string[] }> }) {
  const user = await requireOrganizer('/vendor/sales');
  const [desk, preview, params] = await Promise.all([vendorSalesDesk(user), vendorPreview(user), searchParams]);
  const wanted = typeof params.market === 'string' ? params.market : '';
  const wantedDay = typeof params.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : undefined;
  const current = desk.markets.find((entry) => entry.market.slug === wanted) ?? desk.markets.find((entry) => entry.askDay) ?? desk.markets[0];

  if (!current) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader title="Sales">Keep track of what you sell at each market day.</PageHeader>
        <Callout tone="info" title="Nothing to report yet">
          Once a market lists you, you can add your sales here after each market day.{' '}
          <Link href="/vendor/markets" className={LINK}>
            See your markets
          </Link>
        </Callout>
      </div>
    );
  }

  const where = place(current.market);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Sales">Add what you sold after each market day. It takes about ten seconds.</PageHeader>

      {desk.markets.length > 1 ? (
        <nav aria-label="Your markets" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {desk.markets.map((entry) => {
            const active = entry.market.id === current.market.id;
            return (
              <Link
                key={entry.market.id}
                href={`/vendor/sales?market=${entry.market.slug}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  TAB,
                  active
                    ? 'border-green-700 bg-green-50 text-green-900 dark:border-green-600 dark:bg-green-950/40 dark:text-green-100'
                    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200',
                )}
              >
                {entry.market.name}
                {entry.askDay ? <span className="ml-2 size-2 rounded-full bg-amber-500" aria-label="has a day to report" /> : null}
              </Link>
            );
          })}
        </nav>
      ) : null}

      <div>
        <h2 className="text-lg font-semibold tracking-tight break-words">{current.market.name}</h2>
        {where ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{where}</p> : null}
      </div>

      {current.askDay && !wantedDay ? (
        <Callout tone="waiting" title={`You have not reported ${formatMarketDay(current.askDay)} yet`}>
          Add your total below, or tap &ldquo;I was not there&rdquo; and we will stop asking about that day.
        </Callout>
      ) : null}

      <SalesPanel
        key={current.market.id}
        marketName={current.market.name}
        splits={current.settings.splits}
        dayChoices={current.dayChoices}
        today={desk.today}
        minDay={addDays(desk.today, -MAX_DAYS_BACK)}
        reports={current.reports}
        initialDay={wantedDay ?? current.askDay ?? undefined}
        canEnter={current.open && !preview}
        closedNote={
          preview
            ? 'This is a preview, so the form is hidden.'
            : current.paused
              ? `${current.market.name} is not collecting sales reports right now. Your past entries are still here.`
              : `You are no longer listed at ${current.market.name}. Your past entries are still here.`
        }
        privacy={`Only you and the organizers of ${current.market.name} can see what you enter. It is never public and other vendors never see it. Our support team looks only when you or the market ask for help.`}
        save={saveSalesReportAction.bind(null, current.market.slug)}
        remove={preview ? undefined : deleteSalesReportAction}
      >
        <History desk={current} today={desk.today} />
      </SalesPanel>
    </div>
  );
}
