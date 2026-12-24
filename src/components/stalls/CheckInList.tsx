'use client';

import { useMemo, useState, useTransition } from 'react';
import { Check, CheckCheck, Loader2, MessageSquareText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { setCheckInsAction } from '@/app/(app)/dashboard/markets/[slug]/stalls/actions';
import {
  attendanceTally,
  expectedOn,
  flatStalls,
  allowedOn,
  rosterDays,
  resolveDay,
  type AssignmentRecord,
  type AttendanceRecord,
  type CheckIn,
  type StallLayout,
} from '@/lib/stallRules';
import type { StallDeskVendor } from '@/lib/stalls';
import { cn } from '@/lib/utils';
import { CARD, DAY_CHIP, DAY_CHIP_OFF, DAY_CHIP_ON, GREEN_BUTTON, StallBadge, dayLabel, longDay, plural, relativeDay } from './bits';

interface Entry {
  vendor: StallDeskVendor;
  stallLabel: string | null;
  order: number;
  record: AttendanceRecord | undefined;
}

/**
 * The market-day list, in the order an organizer walks the stalls: one tap
 * for "here", one for "no-show", tap again to undo. Under it, the running
 * log of who showed up, who called off ahead of time and who did not show.
 */
export function CheckInList({
  slug,
  layout,
  vendors,
  records,
  attendance,
  weekdays,
  today,
  onAttendance,
}: {
  slug: string;
  layout: StallLayout;
  vendors: StallDeskVendor[];
  records: AssignmentRecord[];
  attendance: AttendanceRecord[];
  weekdays: readonly string[];
  today: string;
  onAttendance: (attendance: AttendanceRecord[]) => void;
}) {
  const days = useMemo(() => [
    ...rosterDays(vendors, today, weekdays, 2, 30, true),
    ...rosterDays(vendors, today, weekdays, 1),
  ], [today, weekdays, vendors]);
  const [day, setDay] = useState(days.includes(today) ? today : (days[days.length - 1] ?? today));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const future = day > today;

  const { expected, calledOff } = useMemo(() => {
    const stalls = new Map(flatStalls(layout).map((stall) => [stall.id, stall]));
    const stallOf = new Map<string, { label: string; order: number }>();
    for (const [stallId, vendorId] of Object.entries(resolveDay(records, day).plan)) {
      const stall = stalls.get(stallId);
      if (stall) stallOf.set(vendorId, { label: stall.label, order: stall.order });
    }
    const dayRecords = new Map(attendance.filter((row) => row.day === day).map((row) => [row.vendorId, row]));
    const expected: Entry[] = [];
    const calledOff: Entry[] = [];
    for (const vendor of vendors) {
      if (!allowedOn(vendor, day)) continue;
      const record = dayRecords.get(vendor.id);
      const stall = stallOf.get(vendor.id);
      const entry: Entry = { vendor, stallLabel: stall?.label ?? null, order: stall?.order ?? Number.MAX_SAFE_INTEGER, record };
      if (record?.vendorStatus === 'not_coming') calledOff.push(entry);
      // On the list: has a stall that day, is expected by their days, or was already checked.
      else if (stall || record?.checkIn || expectedOn(vendor.days, day, record?.vendorStatus ?? null)) expected.push(entry);
    }
    const byStall = (a: Entry, b: Entry) => a.order - b.order || a.vendor.name.localeCompare(b.vendor.name);
    return { expected: expected.sort(byStall), calledOff: calledOff.sort(byStall) };
  }, [layout, records, attendance, vendors, day]);

  const here = expected.filter((entry) => entry.record?.checkIn === 'present').length;
  const unchecked = expected.filter((entry) => !entry.record?.checkIn);

  function mark(entries: Entry[], value: CheckIn | null) {
    if (entries.length === 0) return;
    const previous = attendance;
    const ids = new Set(entries.map((entry) => entry.vendor.id));
    const kept = attendance.filter((row) => !(row.day === day && ids.has(row.vendorId)));
    const next: AttendanceRecord[] = entries.map((entry) => ({
      vendorId: entry.vendor.id,
      day,
      vendorStatus: entry.record?.vendorStatus ?? null,
      vendorNote: entry.record?.vendorNote ?? null,
      checkIn: value,
    }));
    onAttendance([...kept, ...next]);
    setError(null);
    startTransition(async () => {
      const result = await setCheckInsAction(
        slug,
        day,
        entries.map((entry) => ({ vendorId: entry.vendor.id, value, stallLabel: entry.stallLabel ?? undefined })),
      );
      if (!result.ok) {
        onAttendance(previous);
        setError(result.error);
      }
    });
  }

  const tallies = useMemo(() => {
    const totals = attendanceTally(attendance.filter((row) => row.day <= today));
    return vendors
      .map((vendor) => ({ vendor, tally: totals.get(vendor.id) }))
      .filter((row): row is { vendor: StallDeskVendor; tally: NonNullable<typeof row.tally> } => Boolean(row.tally && row.tally.present + row.tally.noShows + row.tally.calledOff > 0))
      .sort((a, b) => b.tally.noShows - a.tally.noShows || a.vendor.name.localeCompare(b.vendor.name));
  }, [attendance, vendors, today]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Market day">
        {days.map((item) => (
          <button key={item} type="button" aria-pressed={item === day} onClick={() => setDay(item)} className={cn(DAY_CHIP, item === day ? DAY_CHIP_ON : DAY_CHIP_OFF)}>
            {relativeDay(item, today)}
          </button>
        ))}
      </div>

      <section className={cn(CARD, 'flex flex-wrap items-center gap-x-5 gap-y-3 p-4')}>
        <p role="status" className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">{here}</span>
          <span className="text-zinc-600 dark:text-zinc-400">
            {' '}
            of {plural(expected.length, 'vendor', 'vendors')} here{day === today ? ' today' : `, ${dayLabel(day)}`}
          </span>
        </p>
        {pending ? (
          <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            Saving
          </span>
        ) : null}
        {!future && unchecked.length > 1 ? (
          <Button type="button" variant="outline" className="w-full sm:ml-auto sm:w-auto" onClick={() => mark(unchecked, 'present')}>
            <CheckCheck aria-hidden="true" />
            Check in remaining {unchecked.length}
          </Button>
        ) : null}
        {day === today && expected.length > 0 ? (
          <p className="w-full text-xs text-muted-foreground">
            Public profiles appear in “Here today” after check-in. Tap again to undo.
          </p>
        ) : null}
        {future ? <p className="w-full text-sm text-muted-foreground">Check-in opens {longDay(day)}.</p> : null}
        {error ? (
          <div className="w-full">
            <FormAlert>{error}</FormAlert>
          </div>
        ) : null}
      </section>

      {expected.length === 0 && calledOff.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          {vendors.length === 0 ? 'No approved vendors yet.' : 'No vendors scheduled.'}
        </p>
      ) : null}

      {expected.length > 0 ? (
        <ul className={cn(CARD, 'divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
          {expected.map((entry) => (
            <Row key={entry.vendor.id} entry={entry} disabled={future} onMark={(value) => mark([entry], value)} />
          ))}
        </ul>
      ) : null}

      {calledOff.length > 0 ? (
        <section aria-labelledby="called-off">
          <h2 id="called-off" className="text-sm font-semibold">
            Called off · {calledOff.length}
          </h2>
          <ul className={cn(CARD, 'mt-2 divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
            {calledOff.map((entry) => (
              <Row key={entry.vendor.id} entry={entry} disabled={future} calledOff onMark={(value) => mark([entry], value)} />
            ))}
          </ul>
        </section>
      ) : null}

      <details>
        <summary className="cursor-pointer py-3 text-sm font-medium">
          <h2 className="inline">Attendance history · Last 4 months</h2>
        </summary>
        {tallies.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            No attendance recorded.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">No-shows are absences without advance notice.</p>
            <ul className={cn(CARD, 'mt-3 divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800')}>
              {tallies.map(({ vendor, tally }) => (
                <li key={vendor.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-40 wrap-anywhere font-medium">{vendor.name}</span>
                  <span className="text-zinc-600 tabular-nums dark:text-zinc-400">{tally.present} here</span>
                  <span className="text-zinc-600 tabular-nums dark:text-zinc-400">{tally.calledOff} called off</span>
                  <span className={cn('tabular-nums', tally.noShows > 0 ? 'font-semibold text-red-700 dark:text-red-400' : 'text-zinc-600 dark:text-zinc-400')}>
                    {plural(tally.noShows, 'no-show', 'no-shows')}
                  </span>
                  {tally.noShowDays.length > 0 ? (
                    <span className="w-full text-xs text-zinc-500 dark:text-zinc-400">No-show on {tally.noShowDays.slice(0, 6).map(dayLabel).join(', ')}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </div>
  );
}

function Row({ entry, disabled, calledOff, onMark }: { entry: Entry; disabled: boolean; calledOff?: boolean; onMark: (value: CheckIn | null) => void }) {
  const state = entry.record?.checkIn ?? null;
  const said = entry.record?.vendorStatus;
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4',
        state === 'present' && 'bg-green-50 dark:bg-green-950/30',
        state === 'absent' && 'bg-red-50/70 dark:bg-red-950/20',
      )}
    >
      {entry.stallLabel ? <StallBadge label={entry.stallLabel} tone={state === 'present' ? 'taken' : 'plain'} /> : <StallBadge label="No stall" tone="muted" className="min-w-16 text-xs font-medium" />}
      <div className="min-w-0 flex-1 basis-44">
        <p className="wrap-anywhere text-sm font-medium">{entry.vendor.name}</p>
        {entry.vendor.lead ? <p className="wrap-anywhere text-xs">Booth lead · {entry.vendor.lead}</p> : null}
        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
          {state === 'present'
            ? 'Here'
            : state === 'absent'
              ? calledOff
                ? 'Not here, told you ahead'
                : 'No-show'
              : calledOff
                ? 'Not coming'
                : said === 'coming'
                  ? 'Confirmed coming'
                  : entry.vendor.products.join(', ') || 'Expected'}
        </p>
        {entry.record?.vendorNote ? (
          <p className="mt-0.5 flex items-start gap-1 text-xs text-zinc-600 dark:text-zinc-300">
            <MessageSquareText aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
            <span className="min-w-0 break-words">{entry.record.vendorNote}</span>
          </p>
        ) : null}
      </div>
      <div className="ml-auto flex shrink-0 gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={disabled}
          aria-pressed={state === 'absent'}
          aria-label={state === 'absent' ? `Undo: ${entry.vendor.name} is not here` : `${entry.vendor.name} is not here`}
          onClick={() => onMark(state === 'absent' ? null : 'absent')}
          className={cn(state === 'absent' && 'border-red-600 bg-red-600 text-white hover:bg-red-700 hover:text-white dark:bg-red-700')}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
        <Button
          type="button"
          disabled={disabled}
          aria-pressed={state === 'present'}
          aria-label={state === 'present' ? `Undo: ${entry.vendor.name} is here` : `${entry.vendor.name} is here`}
          onClick={() => onMark(state === 'present' ? null : 'present')}
          className={cn('min-w-20', state === 'present' ? GREEN_BUTTON : 'border border-green-700 bg-white text-green-800 hover:bg-green-50 dark:bg-zinc-900 dark:text-green-300 dark:hover:bg-green-950/40')}
        >
          <Check aria-hidden="true" className="size-4" />
          Here
        </Button>
      </div>
    </li>
  );
}
