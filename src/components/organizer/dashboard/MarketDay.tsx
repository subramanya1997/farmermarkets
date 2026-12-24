'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { CalendarDays, ClipboardCheck, LayoutGrid } from 'lucide-react';
import { nextListedDay, type PublicHours, type DayTotals } from '@/lib/dashboardDay';
import { dayIn, localDay } from '@/lib/offeringDays';
import { formatTime, STATUS_LABELS } from '@/components/admin/format';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { homeAction } from './homeAction';

const noop = () => () => {};
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const action = cn(buttonVariants({ variant: 'outline' }), 'flex-1 basis-36 sm:basis-auto');
const primary = 'border-green-700 bg-green-700 text-white hover:bg-green-800 hover:text-white dark:bg-green-700 dark:hover:bg-green-800';

export function MarketDay({ hours, today, fallback, days, timezone, stallsUrl, canAssign, focus }: {
  timezone?: string;
  hours: PublicHours;
  today: string;
  fallback: string;
  days?: Record<string, DayTotals>;
  stallsUrl?: string;
  canAssign: boolean;
  focus?: ReturnType<typeof homeAction>['action'];
}) {
  const date = useSyncExternalStore(noop, () => timezone ? dayIn(timezone) : localDay(), () => today);
  const next = nextListedDay(hours, date);
  const counts = next && days?.[next.day];
  const status = hours.status;
  const closed = status && status.value !== 'active' && (!status.effective_date || status.effective_date <= date);
  const isToday = next?.day === date;
  return (
    <section aria-label="Market day" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-green-900/10 bg-green-50 p-4 sm:p-5 dark:border-green-900 dark:bg-green-950/40">
      <div className="flex min-w-0 items-center gap-3.5 wrap-anywhere">
        {next ? (
          <>
            <time dateTime={next.day} className="flex w-14 shrink-0 flex-col overflow-hidden rounded-lg bg-white text-center shadow-xs ring-1 ring-green-900/10 dark:bg-zinc-900">
              <span className="bg-green-800 py-0.5 text-xs font-semibold uppercase tracking-wider text-white">{month.format(new Date(next.day))}</span>
              <span className="py-1 text-2xl font-semibold tracking-tight">{Number(next.day.slice(-2))}</span>
            </time>
            <div>
              <h3 className="text-xs font-medium text-green-800 dark:text-green-300">{isToday ? 'Market day today' : 'Next market day'}</h3>
              <p className="text-xl font-semibold tracking-tight">{weekday.format(new Date(next.day))}</p>
              <p className="text-sm text-zinc-700 dark:text-zinc-300">{next.hours.map((h) => formatTime(h.opens) + ' – ' + formatTime(h.closes)).join(' · ')}</p>
            </div>
          </>
        ) : (
          <>
            <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-green-700 dark:text-green-400" />
            <div><h3 className="text-sm">Listed hours</h3>
              <p className="font-semibold">{closed ? STATUS_LABELS[status.value] : fallback || 'No hours listed'}</p>
            </div>
          </>
        )}
      </div>
      {counts ? (
        <dl className="grid w-full grid-cols-2 items-start gap-4 border-t border-green-900/10 pt-3 sm:w-auto sm:gap-6 sm:border-0 sm:pt-0 dark:border-green-100/20">
          <div className="flex flex-col-reverse">
            <dt className="text-sm text-zinc-700 dark:text-zinc-300">Vendors expected</dt>
            <dd className="text-2xl font-semibold tabular-nums tracking-tight">{counts.expected}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-sm text-zinc-700 dark:text-zinc-300">{isToday ? 'Checked in' : 'With stalls'}</dt>
            <dd className="text-2xl font-semibold tabular-nums tracking-tight">{isToday ? counts.present : counts.assigned}</dd>
          </div>
        </dl>
      ) : null}
      {stallsUrl && (
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {canAssign && (
            <Link href={stallsUrl + '?tab=assign'} className={cn(action, focus === 'assign' && primary)}>
              <LayoutGrid aria-hidden="true" /> Assign stalls
            </Link>
          )}
          <Link href={stallsUrl + '?tab=checkin'} className={cn(action, focus === 'checkin' && ['order-first', primary])}>
            <ClipboardCheck aria-hidden="true" /> Check in vendors
          </Link>
        </div>
      )}
    </section>
  );
}
