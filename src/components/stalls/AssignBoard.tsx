'use client';

import { useMemo, useState, useTransition } from 'react';
import { ArrowLeftRight, Check, Loader2, Printer, RotateCcw, Sparkles, UserRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { saveStallPlanAction } from '@/app/(app)/dashboard/markets/[slug]/stalls/actions';
import { weekdayOf } from '@/lib/offeringDays';
import {
  WEEKDAY_LABEL,
  assignStall,
  attendsOn,
  autoFill,
  dayChanges,
  defaultPlan,
  flatStalls,
  allowedOn,
  rosterDays,
  resolveDay,
  stallOfVendor,
  stallSize,
  type AssignmentRecord,
  type FlatStall,
  type StallLayout,
  type StallPlan,
} from '@/lib/stallRules';
import type { StallDeskVendor } from '@/lib/stalls';
import { cn } from '@/lib/utils';
import { CARD, DAY_CHIP, DAY_CHIP_OFF, DAY_CHIP_ON, FeatureIcons, GREEN_BUTTON, StallBadge, plural, relativeDay, shortDay } from './bits';

type Picking = { kind: 'stall'; stallId: string } | { kind: 'vendor'; vendorId: string };

/**
 * Who stands where. Pick a market day, then either edit the plan that repeats
 * every such weekday or change that one day only. Tapping a stall picks its
 * vendor; picking a vendor who already has a stall swaps the two. Every tap
 * saves on its own.
 */
export function AssignBoard({
  slug,
  layout,
  vendors: roster,
  records,
  weekdays,
  today,
  onRecords,
}: {
  slug: string;
  layout: StallLayout;
  vendors: StallDeskVendor[];
  records: AssignmentRecord[];
  weekdays: readonly string[];
  today: string;
  onRecords: (records: AssignmentRecord[]) => void;
}) {
  const days = useMemo(() => rosterDays(roster, today, weekdays, 6), [roster, today, weekdays]);
  const [day, setDay] = useState(days[0] ?? today);
  const [onlyThisDay, setOnlyThisDay] = useState(() => roster.some(v => v.approvedDates !== null));
  const vendors = useMemo(() => roster.filter(v => allowedOn(v, onlyThisDay ? day : null)), [roster, day, onlyThisDay]);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const weekday = weekdayOf(day);
  const weekdayLabel = WEEKDAY_LABEL[weekday];
  const stalls = useMemo(() => flatStalls(layout), [layout]);
  const stallById = useMemo(() => new Map(stalls.map((stall) => [stall.id, stall])), [stalls]);
  const vendorById = useMemo(() => new Map(vendors.map((vendor) => [vendor.id, vendor])), [vendors]);
  const usual = defaultPlan(records, weekday);
  const resolved = resolveDay(records, day);
  const plan = onlyThisDay ? resolved.plan : usual;
  const changedToday = new Set(resolved.changed);
  const placedIds = new Set(Object.values(plan));
  const filled = stalls.filter((stall) => plan[stall.id] && vendorById.has(plan[stall.id])).length;
  const waiting = vendors.filter((vendor) => !placedIds.has(vendor.id) && attendsOn(vendor.days, weekday));
  const otherDays = vendors.filter((vendor) => !placedIds.has(vendor.id) && !attendsOn(vendor.days, weekday));
  const emptyCount = stalls.length - filled;

  function commit(next: StallPlan, message?: string) {
    const previous = records;
    const rest = onlyThisDay ? records.filter((record) => record.day !== day) : records.filter((record) => record.weekday !== weekday);
    const added: AssignmentRecord[] = onlyThisDay
      ? dayChanges(usual, next).map((change) => ({ ...change, weekday: null, day }))
      : Object.entries(next).map(([stallId, vendorId]) => ({ stallId, vendorId, weekday, day: null }));
    onRecords([...rest, ...added]);
    setError(null);
    setNotice(message ?? null);
    setPicking(null);
    startTransition(async () => {
      const result = await saveStallPlanAction(slug, onlyThisDay ? { day } : { weekday }, next);
      if (!result.ok) {
        onRecords(previous);
        setNotice(null);
        setError(result.error);
      }
    });
  }

  function fill() {
    const result = autoFill(layout, plan, vendors, weekday);
    if (result.placed === 0) return;
    commit(
      result.plan,
      result.left > 0
        ? `Placed ${plural(result.placed, 'vendor', 'vendors')}. ${plural(result.left, 'vendor still needs', 'vendors still need')} a stall: add stalls in Layout.`
        : `Placed ${plural(result.placed, 'vendor', 'vendors')}.`,
    );
  }

  if (stalls.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        Add stalls in Layout first.
      </p>
    );
  }

  const pickingStall = picking?.kind === 'stall' ? stallById.get(picking.stallId) : undefined;
  const pickingVendor = picking?.kind === 'vendor' ? vendorById.get(picking.vendorId) : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Market day">
        {days.map((item) => (
          <button key={item} type="button" aria-pressed={item === day} onClick={() => setDay(item)} className={cn(DAY_CHIP, item === day ? DAY_CHIP_ON : DAY_CHIP_OFF)}>
            {relativeDay(item, today)}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800" role="group" aria-label="What to change">
        {[
          { on: false, label: `Every ${weekdayLabel}` },
          { on: true, label: `Only ${shortDay(day)}` },
        ].map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={onlyThisDay === option.on}
            onClick={() => {
              setOnlyThisDay(option.on);
              setNotice(null);
            }}
            className={cn(
              'min-h-11 rounded-md px-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-700/40',
              onlyThisDay === option.on ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-950 dark:text-zinc-50' : 'text-zinc-600 dark:text-zinc-400',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <section className={cn(CARD, 'flex flex-col gap-3 p-4')}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <p className="text-sm">
            <span className="text-2xl font-semibold tabular-nums">{filled}</span>
            <span className="text-zinc-600 dark:text-zinc-400"> of {plural(stalls.length, 'stall', 'stalls')} filled</span>
          </p>
          <p className={cn('text-sm', waiting.length > 0 ? 'font-medium text-amber-900 dark:text-amber-200' : 'text-zinc-600 dark:text-zinc-400')}>
            {waiting.length > 0 ? `${plural(waiting.length, 'vendor needs', 'vendors need')} a stall` : vendors.length === 0 ? 'No approved vendors yet' : 'Every vendor has a stall'}
          </p>
          {pending ? (
            <span className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500">
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              Saving
            </span>
          ) : (
            <span className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500">
              <Check aria-hidden="true" className="size-3.5" />
              Saved
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" className={GREEN_BUTTON} disabled={waiting.length === 0 || emptyCount === 0} onClick={fill}>
            <Sparkles aria-hidden="true" />
            Fill empty stalls
          </Button>
          {onlyThisDay && changedToday.size > 0 ? (
            <Button type="button" variant="outline" onClick={() => commit(usual, `Back to the usual ${weekdayLabel} plan.`)}>
              <RotateCcw aria-hidden="true" />
              Restore usual plan
            </Button>
          ) : null}
          <Button asChild variant="outline" className="sm:ml-auto">
            <a href={`/stall-sheet/${slug}?day=${day}`} target="_blank" rel="noopener">
              <Printer aria-hidden="true" />
              Print stall sheet
            </a>
          </Button>
        </div>
        {!onlyThisDay && roster.length > vendors.length ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            For date-specific vendors, choose “Only {shortDay(day)}”.
          </p>
        ) : null}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {onlyThisDay ? 'The usual plan stays unchanged.' : `Assignments repeat every ${weekdayLabel}.`}
        </p>
        {error ? <FormAlert>{error}</FormAlert> : null}
        {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}
      </section>

      {waiting.length > 0 ? (
        <section aria-labelledby="need-stall">
          <h2 id="need-stall" className="text-sm font-semibold">
            Need a stall
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {waiting.map((vendor) => (
              <li key={vendor.id} className="min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={() => setPicking({ kind: 'vendor', vendorId: vendor.id })}
                  className="market-action inline-flex max-w-full items-center gap-2 border border-amber-300 bg-amber-50 text-amber-950 outline-none hover:border-amber-400 focus-visible:ring-2 focus-visible:ring-green-700/40 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <UserRound aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{vendor.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {layout.rows.map((row) => (
        <section key={row.id} aria-label={`Row ${row.name}`} className={cn(CARD, 'overflow-hidden')}>
          <h2 className="border-b border-zinc-200 bg-zinc-50/70 px-4 py-2 text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-950/30">Row {row.name}</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {row.stalls.map((stall) => {
              const vendor = plan[stall.id] ? vendorById.get(plan[stall.id]) : undefined;
              return (
                <li key={stall.id}>
                  <button
                    type="button"
                    onClick={() => setPicking({ kind: 'stall', stallId: stall.id })}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50 dark:hover:bg-zinc-800/50 dark:focus-visible:bg-zinc-800/50"
                  >
                    <StallBadge label={stall.label} tone={vendor ? 'taken' : 'muted'} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm', vendor ? 'font-medium text-zinc-900 dark:text-zinc-50' : 'text-zinc-500 dark:text-zinc-400')}>
                        {vendor ? vendor.name : 'Empty'}
                      </span>
                      {vendor?.products.length ? <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{vendor.products.join(', ')}</span> : null}
                    </span>
                    {onlyThisDay && changedToday.has(stall.id) ? (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">Changed</span>
                    ) : null}
                    <FeatureIcons features={stall.features} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {otherDays.length > 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Not here on {weekdayLabel}s: {otherDays.map((vendor) => vendor.name).join(', ')}. Tap a stall to place one of them anyway.
        </p>
      ) : null}

      <Sheet open={Boolean(picking)} onOpenChange={(open) => (open ? null : setPicking(null))}>
        <SheetContent side="bottom" className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[env(safe-area-inset-bottom)] sm:mx-auto sm:max-w-lg">
          {pickingStall ? (
            <StallPicker
              stall={pickingStall}
              plan={plan}
              vendors={vendors}
              weekday={weekday}
              stallById={stallById}
              onPick={(vendorId) => commit(assignStall(plan, pickingStall.id, vendorId))}
            />
          ) : pickingVendor ? (
            <VendorPicker vendor={pickingVendor} plan={plan} stalls={stalls} vendorById={vendorById} onPick={(stallId) => commit(assignStall(plan, stallId, pickingVendor.id))} />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

const OPTION =
  'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50 dark:hover:bg-zinc-800/50 dark:focus-visible:bg-zinc-800/50';

/** Who goes in this stall? Vendors without a stall first, then the ones who would swap. */
function StallPicker({
  stall,
  plan,
  vendors,
  weekday,
  stallById,
  onPick,
}: {
  stall: FlatStall;
  plan: StallPlan;
  vendors: StallDeskVendor[];
  weekday: string;
  stallById: Map<string, FlatStall>;
  onPick: (vendorId: string | null) => void;
}) {
  const current = plan[stall.id];
  const others = vendors.filter((vendor) => vendor.id !== current);
  const free = others.filter((vendor) => !stallOfVendor(plan, vendor.id));
  const groups = [
    { title: 'Need a stall', list: free.filter((vendor) => attendsOn(vendor.days, weekday)) },
    { title: `Not usually here on ${WEEKDAY_LABEL[weekday]}s`, list: free.filter((vendor) => !attendsOn(vendor.days, weekday)) },
    { title: current ? 'Swap with' : 'Move here from another stall', list: others.filter((vendor) => stallOfVendor(plan, vendor.id)) },
  ].filter((group) => group.list.length > 0);
  const details = [`Row ${stall.rowName}`, stallSize(stall), stall.note].filter(Boolean).join(' · ');
  return (
    <>
      <SheetHeader className="border-b border-zinc-200 dark:border-zinc-800">
        <SheetTitle>Stall {stall.label}</SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-x-2">
          {details}
          <FeatureIcons features={stall.features} />
        </SheetDescription>
      </SheetHeader>
      {current ? (
        <button type="button" className={cn(OPTION, 'border-b border-zinc-200 text-sm font-medium text-red-700 dark:border-zinc-800 dark:text-red-400')} onClick={() => onPick(null)}>
          <X aria-hidden="true" className="size-4" />
          Empty this stall
        </button>
      ) : null}
      {groups.length === 0 ? (
        <p className="px-4 py-6 text-sm text-zinc-600 dark:text-zinc-400">
          {vendors.length === 0 ? 'No approved vendors yet.' : 'No other vendors available.'}
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.title}>
            <h3 className="bg-zinc-50 px-4 py-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:bg-zinc-950/40 dark:text-zinc-400">{group.title}</h3>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {group.list.map((vendor) => {
                const from = stallOfVendor(plan, vendor.id);
                return (
                  <li key={vendor.id}>
                    <button type="button" className={OPTION} onClick={() => onPick(vendor.id)}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{vendor.name}</span>
                        {vendor.products.length ? <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{vendor.products.join(', ')}</span> : null}
                      </span>
                      {from ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                          {current ? <ArrowLeftRight aria-hidden="true" className="size-3.5" /> : null}
                          {stallById.get(from)?.label}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </>
  );
}

/** Where does this vendor go? Empty stalls first, then taken ones, where the vendor standing there loses the stall. */
function VendorPicker({
  vendor,
  plan,
  stalls,
  vendorById,
  onPick,
}: {
  vendor: StallDeskVendor;
  plan: StallPlan;
  stalls: FlatStall[];
  vendorById: Map<string, StallDeskVendor>;
  onPick: (stallId: string) => void;
}) {
  const empty = stalls.filter((stall) => !plan[stall.id] || !vendorById.has(plan[stall.id]));
  const taken = stalls.filter((stall) => plan[stall.id] && vendorById.has(plan[stall.id]));
  const groups = [
    { title: 'Empty stalls', list: empty },
    { title: 'Taken: the vendor there loses the stall', list: taken },
  ].filter((group) => group.list.length > 0);
  return (
    <>
      <SheetHeader className="border-b border-zinc-200 dark:border-zinc-800">
        <SheetTitle>A stall for {vendor.name}</SheetTitle>
        <SheetDescription>{vendor.products.length ? vendor.products.join(', ') : 'Pick where this vendor stands.'}</SheetDescription>
      </SheetHeader>
      {groups.map((group) => (
        <div key={group.title}>
          <h3 className="bg-zinc-50 px-4 py-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:bg-zinc-950/40 dark:text-zinc-400">{group.title}</h3>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {group.list.map((stall) => {
              const there = plan[stall.id] ? vendorById.get(plan[stall.id]) : undefined;
              return (
                <li key={stall.id}>
                  <button type="button" className={OPTION} onClick={() => onPick(stall.id)}>
                    <StallBadge label={stall.label} tone={there ? 'taken' : 'muted'} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{there ? there.name : `Row ${stall.rowName}`}</span>
                      <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{[stallSize(stall), stall.note].filter(Boolean).join(' · ')}</span>
                    </span>
                    <FeatureIcons features={stall.features} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}
