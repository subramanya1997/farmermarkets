import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { vendorPreview } from '@/lib/vendors';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Callout, LINK, place } from '@/components/vendor/bits';
import { SalesPanel } from '@/components/sales/SalesPanel';
import { BarChart } from '@/components/sales/charts';
import { addDays, formatMarketDay } from '@/lib/offeringDays';
import { MAX_DAYS_BACK, formatMoney, plural } from '@/lib/salesRules';
import { deleteSalesReportAction, saveSalesReportAction } from './actions';
import { vendorSalesDesk, type SalesMarketDesk } from './_lib/desk';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sales',
  robots: { index: false, follow: false },
};

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border-t pt-4">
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
    .map((report) => ({
      key: report.day,
      label: formatMarketDay(report.day),
      value: report.totalCents,
      display: formatMoney(report.totalCents),
    }));
  return (
    <section aria-label="Your sales so far" className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label={`${year} so far`} value={formatMoney(total)} hint={plural(thisYear.length, 'market day', 'market days')} />
        <Stat label="Average" value={formatMoney(thisYear.length ? Math.round(total / thisYear.length / 100) * 100 : 0)} hint="Per market day" />
        <Stat label="Best day" value={formatMoney(best)} hint={`In ${year}`} />
      </div>
      {points.length > 1 ? (
        <div className="border-t pt-4">
          <BarChart title="Sales per market day" unit="Sales" points={points} summary={`Last ${plural(points.length, 'entry', 'entries')}`} />
        </div>
      ) : null}
    </section>
  );
}

export default async function VendorSalesPage({
  searchParams,
}: {
  searchParams: Promise<{ market?: string | string[]; day?: string | string[] }>;
}) {
  const user = await requireOrganizer('/vendor/sales');
  const [desk, preview, params] = await Promise.all([vendorSalesDesk(user), vendorPreview(user), searchParams]);
  const wanted = typeof params.market === 'string' ? params.market : '';
  const wantedDay = typeof params.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : undefined;
  const current = desk.markets.find((entry) => entry.market.slug === wanted) ?? desk.markets.find((entry) => entry.askDay) ?? desk.markets[0];

  if (!current) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <h1 className="sr-only">Sales</h1>
        <Callout tone="info" title="Nothing to report yet">
          You can report sales after your first market day.{' '}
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
      <h1 className="sr-only">Sales</h1>
      <div className="space-y-1">
        {desk.markets.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" aria-label={`Switch market, currently ${current.market.name}`}>
                <span className="min-w-0 truncate">{current.market.name}</span>
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)]">
              {desk.markets.map(({ market, askDay }) => (
                <DropdownMenuItem key={market.id} asChild className="min-h-11">
                  <Link
                    href={`/vendor/sales?market=${encodeURIComponent(market.slug)}`}
                    aria-current={market.id === current.market.id ? 'page' : undefined}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">{market.name}</span>
                    {askDay && <span className="text-xs text-amber-800 dark:text-amber-300">Report due</span>}
                    {market.id === current.market.id && <Check aria-hidden />}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <h2 className="text-lg font-semibold tracking-tight break-words">{current.market.name}</h2>
        )}
        {where ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{where}</p> : null}
      </div>

      {current.askDay && !wantedDay ? (
        <Callout tone="waiting" title={`Report due for ${formatMarketDay(current.askDay)}`}>
          Enter your total or choose &ldquo;I was not there&rdquo;.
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
              ? `${current.market.name} has paused sales reports.`
              : `You’re no longer listed at ${current.market.name}.`
        }
        privacy={`Private to you and ${current.market.name}. Support can view sales on request.`}
        save={saveSalesReportAction.bind(null, current.market.slug)}
        remove={preview ? undefined : deleteSalesReportAction}
      >
        <History desk={current} today={desk.today} />
      </SalesPanel>
    </div>
  );
}
