import { SITE_FRAME } from '@/lib/ui';

/** The vendor explorer's results grid; the skeleton fills the same columns. */
export const VENDOR_RESULTS_GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4';

const bar = 'animate-pulse rounded-full bg-zinc-100 dark:bg-zinc-800';

/** Card-shaped blanks while the first vendors are on the way: a row on a phone, a card from `sm` up. */
export function VendorCardSkeletons({ count = 8 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <li
          key={index}
          aria-hidden
          className="h-28 animate-pulse rounded-2xl border border-zinc-200 bg-white sm:h-72 dark:border-zinc-800 dark:bg-zinc-900"
        />
      ))}
    </>
  );
}

/**
 * The vendor explorer's outline, shown while its code loads. Same bars at the
 * same heights as `Vendors` (search row, product chips, results), so the
 * state list below does not jump when the real one takes its place.
 */
export function VendorsSkeleton() {
  return (
    <div aria-hidden className="min-h-[60vh]">
      <div className="w-full border-b border-zinc-200 bg-white py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className={`${SITE_FRAME} flex flex-col gap-2.5`}>
          <div className="flex items-center gap-2">
            <div className="h-10 flex-1 rounded-full border border-zinc-300 dark:border-zinc-700" />
            <div className="h-10 w-12 shrink-0 rounded-full border border-zinc-300 lg:w-44 dark:border-zinc-700" />
            <div className="h-10 w-10 shrink-0 rounded-full border border-zinc-300 lg:w-32 dark:border-zinc-700" />
          </div>
          <div className="flex gap-2 overflow-hidden pb-0.5">
            {['w-28', 'w-24', 'w-28', 'w-20', 'w-24'].map((width, index) => (
              <div key={index} className={`${bar} h-[34px] shrink-0 ${width}`} />
            ))}
          </div>
        </div>
      </div>
      <div className="w-full py-6">
        <div className={SITE_FRAME}>
          <div className={`${bar} mb-4 h-5 w-40`} />
          <ul className={VENDOR_RESULTS_GRID}>
            <VendorCardSkeletons />
          </ul>
        </div>
      </div>
    </div>
  );
}
