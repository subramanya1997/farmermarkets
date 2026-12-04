'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { Sprout } from 'lucide-react';
import { ProductIconBadge, productIcon } from '@/components/ProductIcon';
import { MONTHS, seasonLabel, type DirectoryProduct } from '@/lib/directoryVendorRules';
import { trackEvent } from '@/lib/analytics';
import { cn } from '@/lib/utils';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const noSubscribe = () => () => {};

/** This month as 'jan'..'dec' in the visitor's own clock; null while server rendering (the page is cached for a day). */
function useThisMonth(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => MONTHS[new Date().getMonth()],
    () => null,
  );
}

const inMonth = (p: DirectoryProduct, m: string) => (p.months ?? []).some((x) => x.toLowerCase() === m);

interface Group {
  category: string;
  items: DirectoryProduct[];
}

/**
 * What a vendor sells as one list (source order keeps like items together),
 * each with an icon and its season. What is in season this month comes first
 * and is highlighted; tapping a month narrows the list to that month. The full
 * list, in source order, is in the server-rendered HTML for readers and crawlers.
 */
export function ProductSeasonList({ groups, vendorSlug }: { groups: Group[]; vendorSlug: string }) {
  const [month, setMonth] = useState<string | null>(null);
  const thisMonth = useThisMonth();

  const available = useMemo(() => {
    const months = new Set<string>();
    for (const g of groups) for (const p of g.items) for (const m of p.months ?? []) months.add(m.toLowerCase());
    return months;
  }, [groups]);

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  // A picked month narrows the list; otherwise what is in season now comes
  // first, highlighted, and the rest keep their order below.
  const highlight = month ?? thisMonth;
  const shown = month
    ? all.filter((p) => inMonth(p, month))
    : highlight
      ? [...all.filter((p) => inMonth(p, highlight)), ...all.filter((p) => !inMonth(p, highlight))]
      : all;
  const nowCount = thisMonth ? all.filter((p) => inMonth(p, thisMonth)).length : 0;
  const nameOf = (m: string) => MONTH_FULL[MONTHS.indexOf(m as (typeof MONTHS)[number])];
  const monthName = month ? nameOf(month) : null;
  const intro = monthName
    ? `In season in ${monthName}`
    : thisMonth && nowCount > 0
      ? `${nowCount} in season now, in ${nameOf(thisMonth)}. Tap a month to see other times.`
      : thisMonth
        ? `Nothing listed for ${nameOf(thisMonth)}. Tap a month to see what they have then.`
        : 'In season. Tap a month to see what they have then.';

  const pick = (next: string | null) => {
    setMonth(next);
    if (next)
      trackEvent('vendor_season_month_picked', {
        vendor_slug: vendorSlug,
        month: next,
      });
  };

  return (
    <div>
      {available.size > 0 && (
        <div className="mb-4">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{intro}</p>
            {month && (
              <button
                type="button"
                onClick={() => pick(null)}
                className="shrink-0 text-sm font-medium text-green-700 underline-offset-2 hover:underline dark:text-green-400"
              >
                Show all
              </button>
            )}
          </div>
          <div className="grid max-w-xl grid-cols-6 gap-1 sm:grid-cols-12" role="group" aria-label="Pick a month">
            {MONTHS.map((m, index) => {
              const on = available.has(m);
              const selected = month === m;
              const now = thisMonth === m;
              const active = selected || (!month && now);
              return (
                <button
                  key={m}
                  type="button"
                  disabled={!on}
                  aria-pressed={selected}
                  aria-label={`${MONTH_FULL[index]}${now ? ', this month' : ''}${on ? '' : ', nothing listed'}`}
                  title={MONTH_FULL[index]}
                  onClick={() => pick(selected ? null : m)}
                  className={cn(
                    'flex min-h-11 flex-col items-center justify-center rounded-md text-xs font-semibold leading-tight transition-colors',
                    // Months with nothing listed recede.
                    !on && 'cursor-default bg-zinc-50 font-normal text-zinc-400 dark:bg-zinc-900 dark:text-zinc-600',
                    // Months with produce: a quiet tint, so the one in view stands out.
                    on &&
                      !active &&
                      'bg-green-50 text-green-800 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-300 dark:hover:bg-green-900/50',
                    // The month in view (this month by default, or the one tapped): solid.
                    on && active && 'bg-green-700 text-white shadow-sm dark:bg-green-400 dark:text-zinc-950',
                    // This month keeps an outline when another month is in view.
                    now && !active && 'ring-2 ring-inset ring-green-600 dark:ring-green-400',
                  )}
                >
                  <span>{MONTH_SHORT[index]}</span>
                  {now && <span className="text-[10px] font-medium uppercase tracking-wide opacity-90">Now</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ul className="grid gap-2 sm:grid-cols-2">
        {shown.map((product, index) => {
          const season = seasonLabel(product.months);
          // Only the "now" view marks items; a picked month already filters to them.
          const lit = !month && thisMonth !== null && inMonth(product, thisMonth);
          return (
            <li
              key={`${index}-${product.name}`}
              className={cn(
                'flex items-center gap-3 rounded-xl border px-3 py-2',
                lit ? 'border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/40' : 'border-zinc-200 dark:border-zinc-800',
                !month && thisMonth && nowCount > 0 && !lit && 'opacity-75',
              )}
            >
              <ProductIconBadge
                icon={productIcon(product.name, product.category)}
                className={lit ? 'bg-green-600 text-white dark:bg-green-500 dark:text-zinc-950' : undefined}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                  {product.name}
                  {product.organic && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-xs font-medium text-green-700 dark:text-green-400">
                      <Sprout aria-hidden="true" className="size-3" />
                      Organic
                    </span>
                  )}
                </span>
                {lit ? (
                  <span className="block text-xs font-medium text-green-800 dark:text-green-300">
                    In season now{season ? ` · ${season}` : ''}
                  </span>
                ) : (
                  season && <span className="block text-xs text-zinc-500 dark:text-zinc-400">{season}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
