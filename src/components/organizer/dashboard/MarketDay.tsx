'use client';

import { useSyncExternalStore } from 'react';
import { CalendarDays } from 'lucide-react';
import { nextListedDay, type PublicHours, type DayTotals } from '@/lib/dashboardDay';
import { localDay } from '@/lib/offeringDays';
import { formatTime, STATUS_LABELS } from '@/components/admin/format';

const noop = () => () => {};
const format = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

export function MarketDay({ hours, today, fallback, days }: {
  hours: PublicHours;
  today: string;
  fallback: string;
  days?: Record<string, DayTotals>;
}) {
  const date = useSyncExternalStore(noop, () => localDay(), () => today);
  const next = nextListedDay(hours, date);
  const counts = next && days?.[next.day];
  const status = hours.status;
  const closed = status && status.value !== 'active' && (!status.effective_date || status.effective_date <= date);
  return (
    <div className="flex min-w-0 items-start gap-3 wrap-anywhere">
      <CalendarDays aria-hidden="true" className="mt-1 size-5 shrink-0 text-green-700 dark:text-green-400" />
      <div>
        <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
          {next ? (next.day === date ? 'Market day today' : 'Next listed market day') : 'Listed hours'}
        </p>
        <p className="mt-0.5 text-base font-semibold tracking-tight">
          {next ? format.format(new Date(next.day)) : closed ? STATUS_LABELS[status.value] : fallback || 'No hours listed'}
        </p>
        {next ? <p className="text-sm">{next.hours.map((h) => formatTime(h.opens) + ' – ' + formatTime(h.closes)).join(' · ')}</p> : null}
        {counts && next ? (
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            {counts.expected} {counts.expected === 1 ? 'vendor' : 'vendors'} expected
            {next.day === date ? ` · ${counts.present} here` : counts.expected > 0 ? ` · ${counts.assigned} assigned` : ''}
          </p>
        ) : null}
      </div>
    </div>
  );
}
