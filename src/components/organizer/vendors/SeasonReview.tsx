'use client';

import { createContext, useContext, useId, useState, useTransition, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, TextArea } from '@/components/vendor/fields';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { dayIn } from '@/lib/offeringDays';
import { formatDay } from '@/components/compliance/bits';
import { reviewSeasonLinesAction } from '@/app/(app)/dashboard/markets/[slug]/vendors/actions';
import { estimateForDates, type LineStatus, type SeasonDecisions, type SeasonQuote } from '@/lib/seasonOffer';
import { categoryLabel } from './bits';

type Group = 'dates' | 'products';
type Lines = Record<string, LineStatus>;
const verdicts = { pending: 'Pending', approved: 'Approved', declined: 'Declined' } satisfies Record<LineStatus, string>;
type Changes = { dates: Lines; products: Lines; note: string };
const ReviewContext = createContext<{
  changes: Changes;
  setChanges: (changes: Changes) => void;
  dirty: boolean;
} | null>(null);

function changed(values: Lines, saved: Lines) {
  return Object.entries(values).filter(([key, value]) => saved[key] !== value);
}

/** Work on the current draft so bulk selection preserves even unsaved declines and notes. */
export function approvePending(changes: Changes, group?: Group): Changes {
  const approve = (lines: Lines): Lines => Object.fromEntries(
    Object.entries(lines).map(([key, status]) => [key, status === 'pending' ? 'approved' : status]),
  );
  return {
    ...changes,
    dates: group === 'products' ? changes.dates : approve(changes.dates),
    products: group === 'dates' ? changes.products : approve(changes.products),
  };
}

/** The separate overall decision can advance to another vendor. Guard against losing an unsaved item review. */
export function ReviewWorkspace({ saved, children }: { saved?: SeasonDecisions; children: ReactNode }) {
  const [changes, setChanges] = useState<Changes>(() => ({
    dates: saved?.dates ?? {},
    products: saved?.products ?? {},
    note: saved?.note ?? '',
  }));
  const dirty = !!saved && (changes.note !== saved.note || changed(changes.dates, saved.dates).length > 0 || changed(changes.products, saved.products).length > 0);
  return (
    <ReviewContext.Provider value={saved ? { changes, setChanges, dirty } : null}>
      {dirty ? <LeaveGuard when title="Leave without saving your review?" /> : null}
      <div className="mx-auto flex max-w-6xl min-w-0 flex-col gap-5">{children}</div>
    </ReviewContext.Provider>
  );
}

export function GuardDecision({ children }: { children: ReactNode }) {
  const review = useContext(ReviewContext);
  if (!review) return children;
  const { dates, products } = review.changes;
  const waiting = [...Object.values(dates), ...Object.values(products)].filter(status => status === 'pending').length;
  return (
    <>
      <div className="space-y-1 text-sm">
        <a href={review.dirty ? '#save-review' : '#season-review'} className="font-medium text-green-800 underline underline-offset-4 dark:text-green-300">
          {review.dirty ? 'Save or discard your review first' : waiting > 0 ? `Dates and products · ${waiting} pending` : 'View dates and products'}
        </a>
        {!review.dirty && waiting > 0 ? (
          <p className="text-muted-foreground">Vendor approval leaves these pending.</p>
        ) : null}
      </div>
      <fieldset disabled={review.dirty} className="min-w-0 disabled:opacity-60">{children}</fieldset>
    </>
  );
}

function usd(cents: number) {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function Verdicts({ group, disabled }: { group: Group; disabled: boolean }) {
  const { changes, setChanges } = useContext(ReviewContext)!;
  const id = useId();
  const [pendingOnly, setPendingOnly] = useState(false);
  const values = changes[group];
  const entries = Object.entries(values);
  if (group === 'dates') entries.sort(([a], [b]) => a.localeCompare(b));
  const approved = entries.filter(([, value]) => value === 'approved').length;
  const pending = entries.filter(([, value]) => value === 'pending');
  const visible = pendingOnly && pending.length > 0 ? pending : entries;
  function update(patch: Lines) {
    setChanges({ ...changes, [group]: { ...values, ...patch } });
  }
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium">{group === 'dates' ? 'Dates' : 'Products'}</h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            {[
              approved && `${approved} approved`,
              pending.length && `${pending.length} pending`,
              entries.length > approved + pending.length && `${entries.length - approved - pending.length} declined`,
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        {!disabled && pending.length > 1 ? (
          <Button type="button" variant="outline" onClick={() => setChanges(approvePending(changes, group))}>
            Approve {pending.length} pending {group}
          </Button>
        ) : null}
      </div>
      {!disabled && entries.length > 6 && pending.length > 0 ? (
        <label className="mb-2 inline-flex items-center gap-2">
          <input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
          Show only pending {group}
        </label>
      ) : null}
      <div className="max-h-72 divide-y overflow-y-auto rounded-lg border">
        {visible.map(([key, status], index) => (
          <div key={key} className="flex items-center justify-between gap-2 px-3 py-1.5">
            <label htmlFor={`${id}-${index}`} className="min-w-0 wrap-anywhere">
              {group === 'dates' ? formatDay(key) : categoryLabel(key) || key}
            </label>
            <Select value={status} disabled={disabled} onValueChange={value => update({ [key]: value as LineStatus })}>
              <SelectTrigger id={`${id}-${index}`} className="w-32 shrink-0">
                <SelectValue>{verdicts[status]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(verdicts).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SeasonReview({
  slug, applicationId, saved, quote, submittedAt, editable, timezone,
}: {
  slug: string;
  applicationId: string;
  saved: SeasonDecisions;
  quote: SeasonQuote;
  timezone: string;
  submittedAt: string;
  editable: boolean;
}) {
  const { changes, setChanges, dirty } = useContext(ReviewContext)!;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const dates = Object.values(changes.dates);
  const products = Object.values(changes.products);
  const days = dates.filter((status) => status === 'approved').length;
  const bothPending = dates.includes('pending') && products.includes('pending');
  const declined = dates.includes('declined') || products.includes('declined');
  const rate = quote.dailyCents - quote.discountCents;
  const estimate = estimateForDates(quote, days);
  function save() {
    setError('');
    startTransition(async () => {
      const result = await reviewSeasonLinesAction(slug, applicationId, {
        submittedAt,
        version: saved.version,
        note: changes.note,
        dates: changed(changes.dates, saved.dates),
        products: changed(changes.products, saved.products),
      });
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <fieldset id="season-review" disabled={!editable || pending} className="grid min-w-0 scroll-mt-4 gap-4 px-4 py-4 text-sm">
      <div className="space-y-2">
        <p className="text-zinc-600 dark:text-zinc-400">
          The roster requires both vendor and date approval.
        </p>
        {editable && bothPending ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setChanges(approvePending(changes))}
            >
              {declined ? 'Approve all pending dates and products' : 'Approve all requested dates and products'}
            </Button>
            {declined && <p className="text-xs text-muted-foreground">Declined items stay declined.</p>}
          </>
        ) : null}
        {dirty ? (
          <a href="#save-review" className="block font-medium text-amber-900 underline underline-offset-4 dark:text-amber-200">
            Unsaved changes · Review
          </a>
        ) : null}
      </div>
      <Verdicts group="dates" disabled={!editable} />
      <Verdicts group="products" disabled={!editable} />
      <details className="rounded-lg bg-zinc-50 px-3 tabular-nums open:pb-3 dark:bg-zinc-800">
        <summary className="cursor-pointer py-3 font-medium">Estimate for {days} approved {days === 1 ? 'date' : 'dates'} · {usd(estimate)}</summary>
        <p className="mt-1 text-zinc-600 dark:text-zinc-300">
          {usd(quote.reviewCents)} review + {usd(quote.membershipCents)} membership + {days} × {usd(rate)} per date
          {quote.discountCents > 0 ? ` (includes a ${usd(quote.discountCents)} saving per date)` : ''}.
        </p>
        <p className="mt-1">Original estimate {usd(quote.totalCents)}. No payment collected.</p>
      </details>
      {editable || changes.note ? (
        <details open={!!saved.note}>
          <summary className="cursor-pointer py-3 text-sm font-medium">
            {changes.note ? 'Vendor note' : 'Add a vendor note'}
          </summary>
          <Field label="Date and product note" optional>
            {(props) => <TextArea {...props} value={changes.note} maxLength={1000} rows={2}
              onChange={(event) => setChanges({ ...changes, note: event.target.value })} />}
          </Field>
        </details>
      ) : null}
      {error ? <FormAlert>{error}</FormAlert> : null}
      {editable ? (
        <div id="save-review" className="flex scroll-mt-6 flex-wrap items-center gap-3">
          {dirty || saved.reviewedAt ? (
            <p role="status" className="w-full font-medium">
              {dirty ? 'Saving shares these choices and your note with the vendor.' : `Review saved · ${formatDay(dayIn(timezone, new Date(saved.reviewedAt!)))}`}
            </p>
          ) : null}
          {dirty ? (
            <>
              <Button type="button" onClick={save} className={`${PRIMARY_BUTTON} sm:w-auto`}>{pending ? 'Saving…' : 'Save review'}</Button>
              <Button type="button" variant="outline" onClick={() => { setChanges(saved); setError(''); }}>Discard changes</Button>
            </>
          ) : (
            <a href="#decision" className="font-medium text-green-800 underline underline-offset-4 lg:hidden dark:text-green-300">Go to decision</a>
          )}
        </div>
      ) : null}
    </fieldset>
  );
}
