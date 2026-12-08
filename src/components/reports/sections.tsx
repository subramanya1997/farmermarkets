/**
 * The sections of a market's reports. Used twice: on the reports screen, one
 * per tab, and on the print view, all of them one after another. Server
 * components: the only client pieces are the charts.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Download, Mail, Phone } from 'lucide-react';
import type { CsvTable, MarketReports } from '@/lib/marketSales';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { BarChart, BarList } from '@/components/sales/charts';
import { formatMarketDay } from '@/lib/offeringDays';
import { attendanceLabel } from '@/lib/vendorRules';
import { TOKEN_KINDS, TOKEN_LABELS, formatMoney, monthLabel, plural, summarySentences } from '@/lib/salesRules';
import { cn } from '@/lib/utils';

export type CsvHref = (table: CsvTable) => string;

const CARD = 'rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900 print:border-0 print:p-0 print:shadow-none';
const TH = 'px-3 py-2 text-left text-xs font-medium text-zinc-600 dark:text-zinc-400';
const TD = 'px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-200';
const NUM = 'text-right tabular-nums whitespace-nowrap';

function categoryLabel(code: string | null): string {
  return code ? (PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS] ?? code) : 'No category';
}

function dayLabel(day: string, range: { from: string; to: string }): string {
  return range.from.slice(0, 4) === range.to.slice(0, 4) ? formatMarketDay(day) : `${formatMarketDay(day)}, ${day.slice(0, 4)}`;
}

export function CsvLink({ href, label = 'CSV' }: { href: string; label?: string }) {
  return (
    <a
      href={href}
      download
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 print:hidden"
    >
      <Download aria-hidden="true" className="size-4" />
      {label}
    </a>
  );
}

function Block({ title, note, csv, children }: { title: string; note?: ReactNode; csv?: string; children: ReactNode }) {
  return (
    <section className={cn(CARD, 'flex min-w-0 flex-col gap-3 break-inside-avoid')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">{title}</h3>
          {note ? <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{note}</p> : null}
        </div>
        {csv ? <CsvLink href={csv} /> : null}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-8 text-center dark:border-zinc-700 dark:bg-zinc-900 print:py-3">
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
      <div className="mx-auto mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">{children}</div>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 shadow-xs sm:p-4 dark:border-zinc-800 dark:bg-zinc-900 print:shadow-none">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight break-words text-zinc-900 tabular-nums sm:text-2xl dark:text-zinc-50">{value}</p>
      {hint ? <p className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p> : null}
    </div>
  );
}

function Table({ head, children }: { head: { label: string; num?: boolean }[]; children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0 print:mx-0 print:overflow-visible">
      <table className="w-full min-w-full border-collapse">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800">
            {head.map((column) => (
              <th key={column.label} scope="col" className={cn(TH, column.num && 'text-right')}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">{children}</tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Summary
 * ------------------------------------------------------------------ */

export function summaryText(reports: MarketReports, marketName: string): string {
  const { summary, tokens, range } = reports;
  return summarySentences({ marketName, rangeLabel: range.label, boothShoppers: tokens.summary.transactions, ...summary }).join(' ');
}

export function SummarySection({ reports, marketName, csv, action }: { reports: MarketReports; marketName: string; csv?: CsvHref; action?: ReactNode }) {
  const { summary, tokens } = reports;
  const snap = summary.snapRedeemedCents || summary.vendorSnapCents;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Stat label="Vendors" value={summary.vendorsListed.toLocaleString('en-US')} hint="Listed now" />
        <Stat label="Market days" value={summary.marketDays.toLocaleString('en-US')} hint="With records" />
        <Stat label="Reported sales" value={formatMoney(summary.reportedSalesCents)} hint={plural(summary.vendorsReporting, 'vendor', 'vendors')} />
        <Stat label="SNAP redeemed" value={formatMoney(snap)} hint={summary.snapRedeemedCents ? 'From your booth log' : 'Reported by vendors'} />
      </div>
      <Block title="For your grant or board report" note={`Covers ${reports.range.label}.`} csv={csv?.('summary')}>
        <p className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-200">{summaryText(reports, marketName)}</p>
        {action}
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 border-t border-zinc-200 pt-3 text-sm sm:grid-cols-2 dark:border-zinc-800">
          {[
            ['Vendors listed', summary.vendorsListed.toLocaleString('en-US')],
            ['Vendors who reported sales', summary.vendorsReporting.toLocaleString('en-US')],
            ['Market days with records', summary.marketDays.toLocaleString('en-US')],
            ['Total reported sales', formatMoney(summary.reportedSalesCents)],
            ['SNAP/EBT handed out at the booth', formatMoney(summary.snapIssuedCents)],
            ['SNAP/EBT redeemed by vendors', formatMoney(summary.snapRedeemedCents)],
            ['Matching dollars handed out', formatMoney(summary.matchIssuedCents)],
            ['SNAP/EBT sales reported by vendors', formatMoney(summary.vendorSnapCents)],
            ['Booth shopper visits', tokens.summary.transactions.toLocaleString('en-US')],
            ['Applications received', summary.applicationsReceived.toLocaleString('en-US')],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-1">
              <dt className="text-zinc-600 dark:text-zinc-400">{label}</dt>
              <dd className="font-medium text-zinc-900 tabular-nums dark:text-zinc-50">{value}</dd>
            </div>
          ))}
        </dl>
      </Block>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Sales
 * ------------------------------------------------------------------ */

export function SalesSection({ reports, csv, empty }: { reports: MarketReports; csv?: CsvHref; empty?: ReactNode }) {
  const { sales, range } = reports;
  if (sales.totals.reports === 0) {
    return (
      <Empty title="No sales reported in this period">
        {empty ?? 'Vendors add their sales after each market day. Their numbers show up here.'}
      </Empty>
    );
  }
  const average = sales.byDay.length ? Math.round(sales.totals.totalCents / sales.byDay.length / 100) * 100 : 0;
  const splits = [
    ['Cash', sales.totals.cashCents],
    ['Card', sales.totals.cardCents],
    ['SNAP/EBT', sales.totals.snapCents],
    ['Market tokens', sales.totals.tokenCents],
    ['Other incentives', sales.totals.incentiveCents],
  ].filter(([, cents]) => (cents as number) > 0) as [string, number][];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Reported sales" value={formatMoney(sales.totals.totalCents)} hint={range.label} />
        <Stat label="Average day" value={formatMoney(average)} hint={plural(sales.byDay.length, 'market day', 'market days')} />
        <Stat label="Vendors" value={sales.byVendor.length.toLocaleString('en-US')} hint="Reported sales" />
      </div>

      <Block title="By market day" csv={csv?.('sales-by-day')}>
        {sales.byDay.length > 1 ? (
          <BarChart
            title="Reported sales per market day"
            unit="Sales"
            summary={`${plural(sales.byDay.length, 'market day', 'market days')}, ${formatMoney(sales.totals.totalCents)}`}
            points={sales.byDay.map((row) => ({ key: row.day, label: dayLabel(row.day, range), value: row.totalCents, display: formatMoney(row.totalCents) }))}
          />
        ) : null}
        <Table head={[{ label: 'Market day' }, { label: 'Vendors', num: true }, { label: 'Sales', num: true }]}>
          {[...sales.byDay].reverse().map((row) => (
            <tr key={row.day}>
              <th scope="row" className={cn(TD, 'text-left font-normal')}>
                {dayLabel(row.day, range)}
              </th>
              <td className={cn(TD, NUM)}>{row.vendors}</td>
              <td className={cn(TD, NUM, 'font-medium')}>{formatMoney(row.totalCents)}</td>
            </tr>
          ))}
        </Table>
      </Block>

      <Block title="By vendor" note="Private to each vendor and to you. Please do not share one vendor's numbers with another." csv={csv?.('sales-by-vendor')}>
        <BarList
          limit={10}
          rows={sales.byVendor.map((row) => ({
            key: row.vendorId,
            label: row.vendorName,
            detail: plural(row.days, 'day', 'days'),
            value: row.totalCents,
            display: formatMoney(row.totalCents),
          }))}
        />
      </Block>

      <Block title="By product category" note="Each vendor counts under the first category on their profile." csv={csv?.('sales-by-category')}>
        <BarList
          rows={sales.byCategory.map((row) => ({
            key: row.category ?? 'none',
            label: categoryLabel(row.category),
            detail: plural(row.vendors, 'vendor', 'vendors'),
            value: row.totalCents,
            display: formatMoney(row.totalCents),
          }))}
        />
      </Block>

      {splits.length > 0 ? (
        <Block title="How shoppers paid" note="From the vendors who filled in the split.">
          <BarList rows={splits.map(([label, cents]) => ({ key: label, label, value: cents, display: formatMoney(cents) }))} />
        </Block>
      ) : null}

      {csv ? (
        <p className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-400 print:hidden">
          Every entry, one line per vendor and day.
          <CsvLink href={csv('sales')} label="All entries CSV" />
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * SNAP and tokens
 * ------------------------------------------------------------------ */

export function TokensSection({ reports, csv, dayHref, empty }: { reports: MarketReports; csv?: CsvHref; dayHref?: (day: string) => string; empty?: ReactNode }) {
  const { summary, byVendor } = reports.tokens;
  if (summary.days.length === 0) {
    return (
      <Empty title="No booth records in this period">
        {empty ?? 'Log the SNAP dollars and tokens you hand out each market day, and what each vendor turns back in.'}
        {summary.openingCents > 0 ? <p className="mt-2">Still out with shoppers from before: {formatMoney(summary.openingCents)}.</p> : null}
      </Empty>
    );
  }
  const kinds = TOKEN_KINDS.filter((kind) => summary.issued[kind] > 0 || summary.redeemed[kind] > 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Handed out" value={formatMoney(summary.issuedCents)} hint={summary.transactions ? plural(summary.transactions, 'shopper visit', 'shopper visits') : 'At your booth'} />
        <Stat label="Redeemed" value={formatMoney(summary.redeemedCents)} hint="By vendors" />
        <Stat label="Still out" value={formatMoney(summary.closingCents)} hint="With shoppers" />
      </div>

      <Block
        title="Totals by kind"
        note={summary.openingCents ? `Opened this period with ${formatMoney(summary.openingCents)} still out with shoppers.` : undefined}
      >
        <Table head={[{ label: 'Kind' }, { label: 'Handed out', num: true }, { label: 'Redeemed', num: true }]}>
          {kinds.map((kind) => (
            <tr key={kind}>
              <th scope="row" className={cn(TD, 'text-left font-normal')}>
                {TOKEN_LABELS[kind]}
              </th>
              <td className={cn(TD, NUM)}>{formatMoney(summary.issued[kind])}</td>
              <td className={cn(TD, NUM)}>{formatMoney(summary.redeemed[kind])}</td>
            </tr>
          ))}
        </Table>
      </Block>

      <Block title="By market day" note="The balance is what has been handed out and not yet turned back in." csv={csv?.('tokens-by-day')}>
        <Table head={[{ label: 'Market day' }, { label: 'Out', num: true }, { label: 'In', num: true }, { label: 'Balance', num: true }]}>
          {[...summary.days].reverse().map((row) => (
            <tr key={row.day}>
              <th scope="row" className={cn(TD, 'text-left font-normal')}>
                {dayHref ? (
                  <Link href={dayHref(row.day)} className="font-medium text-green-700 underline underline-offset-2 hover:text-green-800 dark:text-green-400 print:text-inherit print:no-underline">
                    {dayLabel(row.day, reports.range)}
                  </Link>
                ) : (
                  dayLabel(row.day, reports.range)
                )}
              </th>
              <td className={cn(TD, NUM)}>{formatMoney(row.issuedCents)}</td>
              <td className={cn(TD, NUM)}>{formatMoney(row.redeemedCents)}</td>
              <td className={cn(TD, NUM, 'font-medium')}>{formatMoney(row.balanceCents)}</td>
            </tr>
          ))}
        </Table>
      </Block>

      {byVendor.length > 0 ? (
        <Block title="Redeemed by vendor" note="What each vendor turned in: the list to pay vendors back from." csv={csv?.('tokens-by-vendor')}>
          <BarList
            limit={12}
            rows={byVendor.map((row) => ({
              key: row.key,
              label: row.vendorName,
              detail: TOKEN_KINDS.filter((kind) => row.redeemed[kind] > 0)
                .map((kind) => `${TOKEN_LABELS[kind]} ${formatMoney(row.redeemed[kind])}`)
                .join(', '),
              value: row.redeemedCents,
              display: formatMoney(row.redeemedCents),
            }))}
          />
        </Block>
      ) : null}

      {csv ? (
        <p className="flex flex-wrap items-center justify-end gap-2 print:hidden">
          <CsvLink href={csv('tokens-issued')} label="Handed out CSV" />
          <CsvLink href={csv('tokens-redeemed')} label="Redeemed CSV" />
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Roster
 * ------------------------------------------------------------------ */

const STATUS: Record<string, { label: string; tone: string }> = {
  approved: { label: 'Listed', tone: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200' },
  pending: { label: 'Waiting', tone: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200' },
  denied: { label: 'Not approved', tone: 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
};

export function RosterSection({ reports, csv, vendorHref, empty }: { reports: MarketReports; csv?: CsvHref; vendorHref?: (applicationId: string) => string; empty?: ReactNode }) {
  const { roster } = reports;
  if (roster.length === 0) {
    return <Empty title="No vendors yet">{empty ?? 'Vendors who apply to your market show up here with their products and contact details.'}</Empty>;
  }
  const listed = roster.filter((row) => row.status === 'approved').length;
  return (
    <Block title={`${plural(listed, 'vendor', 'vendors')} listed`} note={roster.length > listed ? `${roster.length - listed} more waiting or not approved.` : undefined} csv={csv?.('roster')}>
      <ul className="-mx-4 divide-y divide-zinc-100 sm:mx-0 dark:divide-zinc-800 print:mx-0">
        {roster.map((row) => {
          const status = STATUS[row.status] ?? STATUS.denied;
          const products = row.products.map(categoryLabel).join(', ');
          const days = attendanceLabel(row.days);
          return (
            <li key={row.applicationId} className="flex break-inside-avoid flex-col gap-1 px-4 py-3 sm:px-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {vendorHref ? (
                  <Link href={vendorHref(row.applicationId)} className="min-w-0 text-sm font-semibold break-words text-zinc-900 hover:underline dark:text-zinc-50">
                    {row.name}
                  </Link>
                ) : (
                  <span className="min-w-0 text-sm font-semibold break-words text-zinc-900 dark:text-zinc-50">{row.name}</span>
                )}
                <span className={cn('inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium', status.tone)}>{status.label}</span>
              </div>
              {products || days ? <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">{[products, days].filter(Boolean).join(' · ')}</p> : null}
              {row.stallNote ? <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">Stall: {row.stallNote}</p> : null}
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {row.email ? (
                  <a href={`mailto:${row.email}`} className="inline-flex min-h-9 items-center gap-1.5 break-all text-green-700 hover:underline dark:text-green-400 print:text-inherit">
                    <Mail aria-hidden="true" className="size-3.5 shrink-0" />
                    {row.email}
                  </a>
                ) : null}
                {row.phone ? (
                  <a href={`tel:${row.phone.replace(/[^+\d]/g, '')}`} className="inline-flex min-h-9 items-center gap-1.5 text-green-700 hover:underline dark:text-green-400 print:text-inherit">
                    <Phone aria-hidden="true" className="size-3.5 shrink-0" />
                    {row.phone}
                  </a>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

/* ------------------------------------------------------------------ *
 * Applications
 * ------------------------------------------------------------------ */

export function ApplicationsSection({ reports, csv, empty }: { reports: MarketReports; csv?: CsvHref; empty?: ReactNode }) {
  const { byMonth, rows } = reports.applications;
  if (rows.length === 0) {
    return <Empty title="No applications in this period">{empty ?? 'Share your application link with vendors. Each application is counted here by the month it arrived.'}</Empty>;
  }
  const approved = rows.filter((row) => row.status === 'approved').length;
  const waiting = rows.filter((row) => row.status === 'pending').length;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Received" value={rows.length.toLocaleString('en-US')} hint={reports.range.label} />
        <Stat label="Approved" value={approved.toLocaleString('en-US')} hint={`${Math.round((approved / rows.length) * 100)}% of them`} />
        <Stat label="Waiting" value={waiting.toLocaleString('en-US')} hint="For your answer" />
      </div>
      <Block title="By month" note="Counted in the month each application arrived, with where it stands today." csv={csv?.('applications')}>
        {byMonth.length > 1 ? (
          <BarChart
            title="Applications received per month"
            unit="Applications"
            summary={plural(rows.length, 'application', 'applications')}
            points={byMonth.map((row) => ({ key: row.month, label: monthLabel(row.month), value: row.received, display: String(row.received) }))}
          />
        ) : null}
        <Table head={[{ label: 'Month' }, { label: 'Received', num: true }, { label: 'Approved', num: true }, { label: 'Waiting', num: true }]}>
          {[...byMonth].reverse().map((row) => (
            <tr key={row.month}>
              <th scope="row" className={cn(TD, 'text-left font-normal')}>
                {monthLabel(row.month)}
              </th>
              <td className={cn(TD, NUM, 'font-medium')}>{row.received}</td>
              <td className={cn(TD, NUM)}>{row.approved}</td>
              <td className={cn(TD, NUM)}>{row.waiting}</td>
            </tr>
          ))}
        </Table>
      </Block>
    </div>
  );
}
