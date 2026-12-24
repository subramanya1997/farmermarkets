'use client';

import { useState } from 'react';
import { BookOpen, Check, LockKeyhole } from 'lucide-react';
import {
  estimateForDates,
  quoteSeason,
  marketDay,
  type SeasonDecisions,
  type SeasonOffer,
  type SeasonQuote,
  type SeasonRequest,
  type SeasonSubmission,
} from '@/lib/seasonOffer';
import { selectedConflicts, type DateConflict } from '@/lib/applicationReuse';
import { Button } from '@/components/ui/button';
import { answerText } from '@/lib/seasonRules';
import { cn } from '@/lib/utils';
import { Field, FieldGroup, SectionCard, SelectInput, TextArea, TextInput, useFieldError } from './fields';
import { Callout, LINK, formatDay, plural } from './bits';
import { eligibleDates, initialRequest, updateRequest } from './seasonRequest';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const price = (cents: number) => money.format(cents / 100);
const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const option = (value: string) => ({ value, label: value });
const hint = 'text-sm text-zinc-600 dark:text-zinc-400';

function ScheduleWarning({ conflicts, dates }: { conflicts: DateConflict[]; dates: string[] }) {
  const overlapping = selectedConflicts(conflicts, dates);
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="empty:hidden">
      {overlapping.length > 0 && (
        <Callout tone="waiting" title="Approved elsewhere">
          <ul className="mb-1">
            {overlapping.map(({ date, markets }) => (
              <li key={date}>
                <strong>{formatDay(date)}</strong> · {markets.join(', ')}
              </li>
            ))}
          </ul>
          Private reminder. You can still apply.
        </Callout>
      )}
    </div>
  );
}

interface FieldProps {
  conflicts?: DateConflict[];
  offer: SeasonOffer;
  value: SeasonRequest;
  onChange: (changes: Partial<SeasonRequest>) => void;
}

function MarketDates({ offer, value, onChange, today, conflicts = [] }: FieldProps & { today: string }) {
  const available = eligibleDates(offer, value.type, today);
  const months = [...new Set(offer.dates.filter((date) => date >= today).map((date) => date.slice(0, 7)))];
  const [month, setMonth] = useState(() => (value.dates[0] || available[0])?.slice(0, 7) ?? months[0]);
  const error = useFieldError('request.dates');
  const active = months.includes(month) ? month : months[0];
  const shown = offer.dates.filter((date) => date >= today && date.startsWith(active));
  const selected = new Set(value.dates);
  const booked = new Set(conflicts.map(({ date }) => date));
  const weekday = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay();
  // Only offer a shortcut if it selects several dates and differs from Select all.
  const dayCounts = new Map<number, number>();
  for (const day of available.map(weekday)) dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  const weekdays = [...dayCounts.keys()].filter(day => dayCounts.get(day)! > 1);
  function toggle(day: string) {
    if (selected.has(day)) selected.delete(day);
    else selected.add(day);
    onChange({ dates: available.filter((date) => selected.has(date)) });
  }
  return (
    <FieldGroup legend="Requested dates" path="request.dates">
      <div data-field-error={error || undefined} tabIndex={-1}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold" aria-live="polite">
            {value.dates.length} selected
          </span>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <button type="button" className={LINK} disabled={!available.length} onClick={() => onChange({ dates: available })}>
              Select all available
            </button>
            <button type="button" className={LINK} disabled={!selected.size} onClick={() => onChange({ dates: [] })}>
              Clear
            </button>
          </div>
        </div>
        {dayCounts.size > 1 && weekdays.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {weekdays.map((day) => (
              <Button
                variant="outline"
                key={day}
                type="button"
                onClick={() => onChange({ dates: available.filter((date) => selected.has(date) || weekday(date) === day) })}
              >
                + All {['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][day]}
              </Button>
            ))}
          </div>
        )}
        {!value.type ? (
          <p className={hint}>Choose a vendor type first.</p>
        ) : !months.length ? (
          <p className={hint}>No upcoming dates.</p>
        ) : (
          <>
            {months.length > 1 && <div className="mt-3 flex flex-wrap gap-2">
              {months.map((item) => (
                <Button
                  variant="outline"
                  key={item}
                  type="button"
                  aria-pressed={item === active}
                  onClick={() => setMonth(item)}
                  className="aria-pressed:border-green-700 aria-pressed:bg-green-50 aria-pressed:text-green-900 dark:aria-pressed:bg-green-950 dark:aria-pressed:text-green-200"
                >
                  {new Date(item + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}
                  {value.dates.some((d) => d.startsWith(item)) ? ' · ' + value.dates.filter((d) => d.startsWith(item)).length : ''}
                </Button>
              ))}
            </div>}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {shown.map((day) => {
                const full = !available.includes(day);
                return (
                  <label
                    key={day}
                    className={cn(
                      'market-control flex cursor-pointer items-center gap-2 border px-2 py-1.5 text-sm',
                      full && 'cursor-default text-zinc-500',
                      selected.has(day) && 'border-green-700 bg-green-50 dark:bg-green-950',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(day)}
                      disabled={full}
                      onChange={() => toggle(day)}
                      className="size-4 shrink-0 accent-green-700"
                    />
                    <span>
                      {dateLabel(day)}
                      {full && <span className="block text-xs">Sold out</span>}
                      {!full && booked.has(day) && <span className="block text-xs text-amber-800 dark:text-amber-200">Approved elsewhere</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </>
        )}
      </div>
    </FieldGroup>
  );
}

export function SeasonApplicationFields({
  offer,
  value,
  onChange,
  today,
  catalog,
  conflicts = [],
}: FieldProps & { today: string; catalog: string[] }) {
  const [showPlacement] = useState(() => Boolean(value.preference));
  return (
    <>
      <section aria-label="Selling dates" className="space-y-4">
        <Field label="Vendor type" path="request.type">
          {(control) => (
            <SelectInput
              {...control}
              value={value.type || undefined}
              placeholder="Choose a vendor type"
              options={offer.types.map((type) => ({
                value: type.name,
                label: type.name + ' · ' + price(type.dailyCents).replace(/\.00$/, '') + '/stall/day',
              }))}
              onChange={(type) => onChange({ type: type ?? '' })}
            />
          )}
        </Field>
        <MarketDates offer={offer} value={value} today={today} onChange={onChange} conflicts={conflicts} />
        <ScheduleWarning conflicts={conflicts} dates={value.dates} />
      </section>

      <section aria-label="Products and space" className="space-y-4 border-t pt-4">
        <div className="space-y-2">
          {catalog.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {catalog.map((product) => {
                const chosen = value.products.includes(product);
                return (
                  <Button
                    variant="outline"
                    type="button"
                    key={product}
                    aria-pressed={chosen}
                    className="aria-pressed:border-green-700 aria-pressed:text-green-800 dark:aria-pressed:text-green-300"
                    onClick={() =>
                      onChange({
                        products: chosen
                          ? value.products.filter((item) => item !== product)
                          : [...value.products.filter((p) => p.trim()), product],
                      })
                    }
                  >
                    {chosen && <Check className="size-4 shrink-0" aria-hidden />}
                    {product}
                  </Button>
                );
              })}
            </div>
          )}
          <Field label="Products to sell" path="request.products" hint="One per line · Up to 50 products, 120 characters each">
            {(control) => (
              <TextArea
                {...control}
                rows={3}
                placeholder={'Basil\nCherry tomatoes'}
                maxLength={6049}
                value={value.products.join('\n')}
                onChange={(e) => onChange({ products: e.target.value.split('\n') })}
              />
            )}
          </Field>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <Field label="Space" path="request.stall">
            {(control) => (
              <SelectInput
                {...control}
                options={offer.stalls.map(option)}
                value={value.stall || undefined}
                placeholder="Select space"
                onChange={(stall) => onChange({ stall: stall ?? '' })}
              />
            )}
          </Field>
          <Field label="Quantity" path="request.quantity">
            {(control) => (
              <SelectInput
                {...control}
                options={Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }))}
                value={value.quantity}
                onChange={(quantity) => onChange({ quantity: quantity ?? 1 })}
              />
            )}
          </Field>
        </div>
        <details open={showPlacement || undefined} className="text-sm">
          <summary className="cursor-pointer font-medium text-green-800 dark:text-green-300">Placement requests (optional)</summary>
          <Field label="Preferred location" className="mt-2" path="request.preference" hint="The market assigns your space.">
            {(control) => (
              <TextArea
                {...control}
                rows={2}
                maxLength={2048}
                value={value.preference}
                placeholder="Access to power or a corner space"
                onChange={(e) => onChange({ preference: e.target.value })}
              />
            )}
          </Field>
        </details>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Booth lead" path="request.lead">
            {(control) => (
              <TextInput
                {...control}
                value={value.lead}
                maxLength={120}
                placeholder="Who will be there?"
                onChange={(e) => onChange({ lead: e.target.value })}
              />
            )}
          </Field>
          <Field label="Lead’s phone" path="request.phone">
            {(control) => (
              <TextInput {...control} value={value.phone} type="tel" maxLength={40} onChange={(e) => onChange({ phone: e.target.value })} />
            )}
          </Field>
        </div>
        <p className={cn(hint, 'flex items-center gap-2')}>
          <LockKeyhole className="size-4 shrink-0" aria-hidden />
          Booth contact stays off your public listing.
        </p>
      </section>
    </>
  );
}

function FeeBreakdown({ quote, count }: { quote: SeasonQuote; count: number }) {
  return (
    <div className="rounded-xl bg-zinc-50 p-4 text-sm dark:bg-zinc-800">
      <dl aria-live="polite" className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums [&_dd]:text-right">
        <dt>Application review</dt>
        <dd>{price(quote.reviewCents)}</dd>
        <dt>Membership on approval</dt>
        <dd>{price(quote.membershipCents)}</dd>
        <dt>
          {plural(count, 'date', 'dates')} × {price(quote.dailyCents)}
        </dt>
        <dd>{price(quote.dailyCents * count)}</dd>
        {quote.discountCents > 0 && (
          <>
            <dt>Plan discount</dt>
            <dd>−{price(quote.discountCents * count)}</dd>
          </>
        )}
        <dt className="font-semibold">Estimated total</dt>
        <dd className="font-semibold">{price(quote.totalCents)}</dd>
      </dl>
      <p className="mt-3 border-t pt-3 text-xs">Assumes all dates are approved. No payment is taken or authorized.</p>
    </div>
  );
}

export function SeasonAgreement({ offer, value, onChange, conflicts = [] }: FieldProps) {
  const quote = quoteSeason(offer, value);
  return (
    <SectionCard title="Fees and agreement">
      <Field label="Payment plan" path="request.plan">
        {(control) => (
          <SelectInput
            {...control}
            options={offer.plans.map((plan) => ({
              value: plan.name,
              label: plan.name + (plan.discountCents ? ' · ' + price(plan.discountCents) + ' off per day' : ''),
            }))}
            value={value.plan || undefined}
            placeholder="Choose a plan"
            onChange={(plan) => onChange({ plan: plan ?? '' })}
          />
        )}
      </Field>
      {quote ? <FeeBreakdown quote={quote} count={value.dates.length} /> : <p className={hint}>Choose a plan for your estimate.</p>}
      {value.dates.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Review {plural(value.dates.length, 'requested date', 'requested dates')}</summary>
          <p className="mt-2">{value.dates.map(formatDay).join(' · ')}</p>
        </details>
      )}
      <ScheduleWarning conflicts={conflicts} dates={value.dates} />
      <p className="break-words whitespace-pre-line">{offer.agreement}</p>
      <Field
        label="I agree to the market’s terms"
        path="request.agreed"
        className="flex-row-reverse flex-wrap items-center justify-end gap-3 [&>p]:w-full"
      >
        {(control) => (
          <input
            {...control}
            type="checkbox"
            className="size-5 accent-green-700"
            checked={value.agreed}
            onChange={(e) => onChange({ agreed: e.target.checked })}
          />
        )}
      </Field>
      <Field label="Type your full name to sign" path="request.signature">
        {(control) => (
          <TextInput
            {...control}
            autoComplete="off"
            value={value.signature}
            maxLength={120}
            onChange={(e) => onChange({ signature: e.target.value })}
          />
        )}
      </Field>
    </SectionCard>
  );
}

export function SeasonApplicationPreview({ offer }: { offer: SeasonOffer }) {
  const today = marketDay(offer.timezone);
  const [value, setValue] = useState(() => initialRequest(offer, 0, today));
  const onChange = (changes: Partial<SeasonRequest>) => setValue((previous) => updateRequest(offer, previous, changes, today));
  return (
    <div className="space-y-4">
      {offer.welcome && <p className="break-words whitespace-pre-line">{offer.welcome}</p>}
      {/^https?:\/\//i.test(offer.handbook) && (
        <a href={offer.handbook} target="_blank" rel="noopener noreferrer" className={cn(LINK, 'flex w-fit items-center gap-2 text-sm')}>
          <BookOpen className="size-4" aria-hidden /> Read the vendor handbook
        </a>
      )}
      <SeasonApplicationFields offer={offer} value={value} onChange={onChange} today={today} catalog={[]} />
      <SeasonAgreement offer={offer} value={value} onChange={onChange} />
    </div>
  );
}

export function SeasonReceipt({
  submission,
  decisions,
  managed,
}: {
  submission: SeasonSubmission;
  decisions: SeasonDecisions | null;
  managed: boolean;
}) {
  const { request, offer, quote, submittedAt } = submission;
  const approvedDates = request.dates.filter((date) => decisions?.dates[date] === 'approved');
  const approved = approvedDates.length;
  const adjusted = estimateForDates(quote, approved);
  return (
    <SectionCard
      title={managed ? 'Received by the market organizer' : 'Application received'}
      description={new Date(submittedAt).toLocaleDateString('en-US', { timeZone: offer.timezone, dateStyle: 'long' })}
    >
      {offer.confirmation && <p className="break-words whitespace-pre-line">{offer.confirmation}</p>}
      {decisions?.note && <Callout title="Note from the market">{decisions.note}</Callout>}
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        {(['dates', 'products'] as const).map((key) => (
          <div key={key}>
            <h3 className="font-semibold">{key === 'dates' ? 'Requested dates' : 'Products'}</h3>
            <ul className="mt-2 max-h-56 divide-y overflow-auto">
              {request[key].map((item) => {
                const verdict = decisions?.[key][item] ?? 'pending';
                return (
                  <li key={item} className="flex justify-between gap-2 py-2">
                    <span className="break-words">{key === 'dates' ? formatDay(item) : item}</span>
                    <span
                      className={cn(
                        'capitalize',
                        verdict === 'approved'
                          ? 'text-green-700 dark:text-green-300'
                          : verdict === 'declined'
                            ? 'text-red-700 dark:text-red-300'
                            : hint,
                      )}
                    >
                      {verdict}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-sm break-words">
        {request.type} · {request.quantity} × {request.stall} · {request.plan}
      </p>
      {approved > 0 && approved < request.dates.length && (
        <p className="text-sm font-semibold">
          {price(adjusted)} estimated with {plural(approved, 'approved date', 'approved dates')}, review and membership.
        </p>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">View signed application and original estimate</summary>
        <div className="mt-4 space-y-3 break-words">
          <p>
            Booth lead · {request.lead} · {request.phone}
          </p>
          {request.preference && <p>{request.preference}</p>}
          {submission.questions.map((question) => {
            const answer = submission.answers[question.id];
            return (
              <p key={question.id}>
                <strong>{question.label}</strong>
                <br />
                {answerText(answer) || '—'}
              </p>
            );
          })}
          <FeeBreakdown quote={quote} count={request.dates.length} />
          <p className="whitespace-pre-line">{offer.agreement}</p>
          <p>
            Signed by {request.signature} · Version {request.revision}
          </p>
        </div>
      </details>
    </SectionCard>
  );
}
