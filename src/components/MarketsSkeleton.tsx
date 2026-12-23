import { SITE_FRAME } from '@/lib/ui';

/** The explorer's results grid; the skeleton fills the same columns. */
export const RESULTS_GRID =
  'grid grid-flow-row-dense grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4';

const bar = 'animate-pulse rounded-full bg-zinc-100 dark:bg-zinc-800';

/** Card-shaped blanks for the results grid while its markets are on the way. */
export function MarketCardSkeletons({ count = 8 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className="flex h-40 animate-pulse flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="h-4 w-3/5 rounded bg-zinc-100 dark:bg-zinc-800" />
          <div className="h-3 w-2/5 rounded bg-zinc-100 dark:bg-zinc-800" />
          <div className="h-3 w-1/2 rounded bg-zinc-100 dark:bg-zinc-800" />
        </div>
      ))}
    </>
  );
}

/**
 * The explorer's outline, shown while its code loads. Same bars at the same
 * heights as `Markets` (search row, filter chips, results), so the page below
 * does not move when the real one takes its place.
 */
export function MarketsSkeleton() {
  return (
    <div aria-hidden className="min-h-[calc(100vh-4rem)]">
      <div className="w-full border-b border-zinc-200 bg-white py-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className={`${SITE_FRAME} flex items-center gap-2`}>
          <div className="h-10 flex-1 rounded-full border border-zinc-300 dark:border-zinc-700" />
          <div className="h-10 w-10 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-700 lg:w-44" />
          <div className="hidden h-10 w-10 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-700 md:block lg:w-32" />
        </div>
      </div>
      <div className="w-full border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className={`${SITE_FRAME} py-3`}>
          <div className="flex items-center gap-2 overflow-hidden pb-0.5">
            {['w-28', 'w-32', 'w-28', 'w-24', 'w-20'].map((width, index) => (
              <div key={index} className={`${bar} h-[34px] shrink-0 ${width}`} />
            ))}
          </div>
        </div>
      </div>
      <div className="w-full py-8">
        <div className={SITE_FRAME}>
          <div className={`${bar} mb-5 h-5 w-56`} />
          <div className={RESULTS_GRID}>
            <MarketCardSkeletons />
          </div>
        </div>
      </div>
    </div>
  );
}
