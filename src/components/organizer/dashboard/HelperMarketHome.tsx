import Link from 'next/link';
import { ArrowUpRight, CalendarDays, ClipboardCheck, Eye, Store, Users } from 'lucide-react';
import type { ListingEdits } from '@/lib/listingEdits';
import type { HelperVendor } from '@/lib/marketHelperView';
import { formatDay } from '@/components/compliance/bits';
import { Panel } from '@/components/admin/bits';
import { formatTime } from '@/components/admin/format';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const DAY = (code: string) => code.charAt(0).toUpperCase() + code.slice(1, 3);

/**
 * A helper's view of one market: when it runs and who sells there. Nothing
 * here can be changed; owners and managers get the editor instead.
 */
export function HelperMarketHome({ slug, listing, vendors }: { slug: string; listing: ListingEdits; vendors: HelperVendor[] }) {
  const schedules = listing.schedules ?? [];
  return (
    <div className="space-y-6">
      <p className="flex items-start gap-2 rounded-lg border bg-white px-4 py-3 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
        <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-500" />
        <span>
          Only owners and managers can edit listings or decide applications.
        </span>
      </p>

      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Link href={`/dashboard/markets/${slug}/stalls?tab=checkin`} className={cn(buttonVariants(), 'col-span-2')}>
          <ClipboardCheck aria-hidden="true" />
          Check in vendors
        </Link>
        <Link href={`/markets/${slug}`} target="_blank" rel="noopener" className={buttonVariants({ variant: 'outline' })}>
          Public page
          <ArrowUpRight aria-hidden="true" />
        </Link>
        <Link href={`/dashboard/markets/${slug}/team`} className={buttonVariants({ variant: 'outline' })}>
          <Users aria-hidden="true" />
          Team
        </Link>
      </div>

      <Panel
        title={
          <span className="flex items-center gap-1.5">
            <CalendarDays aria-hidden="true" className="size-4 text-zinc-500" />
            Market days
          </span>
        }
      >
        {schedules.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">No days and hours on the listing yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {schedules.map((schedule, index) => (
              <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
                <span className="font-medium">{schedule.weekdays.map(DAY).join(', ')}</span>
                <span className="text-zinc-600 tabular-nums dark:text-zinc-400">
                  {formatTime(schedule.opens)} to {formatTime(schedule.closes)}
                  {schedule.label ? ` · ${schedule.label}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title={
          <span className="flex items-center gap-1.5">
            <Store aria-hidden="true" className="size-4 text-zinc-500" />
            Vendors ({vendors.length})
          </span>
        }
      >
        {vendors.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">No approved vendors yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {vendors.map((vendor) => (
              <li key={vendor.id} className="px-4 py-2.5">
                <p className="font-medium">{vendor.name}</p>
                {vendor.approvedDates || vendor.days.length > 0 || vendor.stallNote ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {[
                      vendor.approvedDates && vendor.approvedDates.length > 3
                        ? `${vendor.approvedDates.length} approved dates`
                        : vendor.approvedDates ? vendor.approvedDates.map(formatDay).join(', ') || 'No approved dates' : vendor.days.map(DAY).join(', '),
                      vendor.stallNote,
                    ].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
