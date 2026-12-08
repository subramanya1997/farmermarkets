import Link from 'next/link';
import { RANGE_LABELS, rangeQuery, type RangePreset, type ReportRange } from '@/lib/salesRules';
import { cn } from '@/lib/utils';

export const REPORT_TABS = ['summary', 'sales', 'snap', 'roster', 'applications'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export const TAB_LABELS: Record<ReportTab, string> = {
  summary: 'Summary',
  sales: 'Sales',
  snap: 'SNAP',
  roster: 'Roster',
  applications: 'Applied',
};

export function readTab(value: unknown): ReportTab {
  return (REPORT_TABS as readonly unknown[]).includes(value) ? (value as ReportTab) : 'summary';
}

const PRESETS: RangePreset[] = ['year', '30d', '90d', 'last-year', 'all'];

const CHIP =
  'inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 sm:min-h-9';
const CHIP_ON = 'border-green-700 bg-green-50 text-green-900 dark:border-green-600 dark:bg-green-950/40 dark:text-green-100';
const CHIP_OFF = 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800';

/**
 * The date range: presets as one-tap chips, and two date fields for anything
 * else. Plain links and a GET form, so it works before the page hydrates and
 * the address can be bookmarked or shared with a co-organizer.
 */
export function RangePicker({ base, tab, range, today }: { base: string; tab: ReportTab; range: ReportRange; today: string }) {
  return (
    <div className="flex flex-col gap-2 print:hidden">
      <nav aria-label="Date range" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
        {PRESETS.map((preset) => (
          <Link
            key={preset}
            href={`${base}?tab=${tab}&range=${preset}`}
            aria-current={range.preset === preset ? 'true' : undefined}
            className={cn(CHIP, range.preset === preset ? CHIP_ON : CHIP_OFF)}
          >
            {RANGE_LABELS[preset]}
          </Link>
        ))}
      </nav>
      <details className="group" open={range.preset === 'custom'}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-md text-sm font-medium text-green-700 underline underline-offset-2 sm:min-h-9 dark:text-green-400">
          {range.preset === 'custom' ? range.label : 'Pick your own dates'}
        </summary>
        <form method="get" action={base} className="mt-2 flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value={tab} />
          <input type="hidden" name="range" value="custom" />
          <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            From
            <input
              type="date"
              name="from"
              required
              max={today}
              defaultValue={range.preset === 'all' ? '' : range.from}
              className="h-12 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            To
            <input
              type="date"
              name="to"
              required
              max={today}
              defaultValue={range.to}
              className="h-12 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
          <button type="submit" className="h-12 rounded-md bg-green-700 px-5 text-base font-medium text-white hover:bg-green-800">
            Show
          </button>
        </form>
      </details>
    </div>
  );
}

/** Short tabs as links: each tab has its own address, and the range rides along. */
export function ReportTabs({ base, tab, range, counts }: { base: string; tab: ReportTab; range: ReportRange; counts?: Partial<Record<ReportTab, number>> }) {
  return (
    <nav aria-label="Reports" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 print:hidden [&::-webkit-scrollbar]:hidden">
      <ul className="inline-flex h-12 min-w-full items-center gap-0.5 rounded-lg bg-zinc-100 p-[3px] sm:min-w-0 dark:bg-zinc-800">
        {REPORT_TABS.map((value) => (
          <li key={value} className="flex h-full flex-1">
            <Link
              href={`${base}?tab=${value}&${rangeQuery(range)}`}
              aria-current={tab === value ? 'page' : undefined}
              scroll={false}
              className={cn(
                'inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-sm sm:px-3 font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700',
                tab === value ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-950 dark:text-zinc-50' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
              )}
            >
              {TAB_LABELS[value]}
              {counts?.[value] ? <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">{counts[value]}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
