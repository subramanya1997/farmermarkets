'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AddButton, Field, FieldError, RemoveButton, SectionCard, TextArea, TextInput } from '@/components/vendor/fields';
import type { SeasonOffer } from '@/lib/seasonOffer';
import { formatDay, plural } from './bits';
import { addMarketDates, firstMarketDay, removeMarketDate } from './offerDates';

interface Props {
  offer: SeasonOffer;
  startsOn: string | null;
  endsOn: string | null;
  weekdays: string[];
  update: (patch: Partial<SeasonOffer>) => void;
}

function Dates({ offer, startsOn, endsOn, update, weekdays }: Props) {
  const [first, setFirst] = useState('');
  const [through, setThrough] = useState('');
  const [issue, setIssue] = useState('');
  const [added, setAdded] = useState('');
  function add(start: string, end: string) {
    const result = addMarketDates(offer.dates, start, end, startsOn, endsOn);
    setAdded('');
    if (typeof result === 'string') return setIssue(result);
    update({ dates: result });
    setAdded(`Added ${plural(result.length - offer.dates.length, 'market day', 'market days')}.`);
    setIssue('');
    setFirst('');
    setThrough('');
  }
  return (
    <SectionCard title="Market dates">
      {startsOn && endsOn && weekdays.length > 0 && (
        <div>
          <p className="mb-2 text-sm">
            {formatDay(startsOn)} to {formatDay(endsOn)}
          </p>
          <div className="flex flex-wrap gap-2">
            {weekdays.map((weekday) => {
              const start = firstMarketDay(startsOn, endsOn, weekday);
              return (
                start && (
                  <Button type="button" key={weekday} variant="outline" onClick={() => add(start, endsOn)}>
                    Add every {weekday}
                  </Button>
                )
              );
            })}
          </div>
        </div>
      )}
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="First date to add">
          {(control) => (
            <TextInput
              {...control}
              type="date"
              min={startsOn ?? undefined}
              max={endsOn ?? undefined}
              value={first}
              onChange={(event) => {
                setFirst(event.target.value);
                setIssue('');
                setAdded('');
              }}
            />
          )}
        </Field>
        <Field label="Repeat weekly through" optional>
          {(control) => (
            <TextInput
              {...control}
              type="date"
              min={first || startsOn || undefined}
              max={endsOn ?? undefined}
              value={through}
              onChange={(event) => {
                setThrough(event.target.value);
                setIssue('');
                setAdded('');
              }}
            />
          )}
        </Field>
        <Button variant="outline" type="button" onClick={() => add(first, through)}>
          {through ? 'Add weekly dates' : 'Add date'}
        </Button>
      </div>
      <div aria-live="polite">
        <FieldError message={issue} />
        <p className="text-sm font-medium">
          {added} {plural(offer.dates.length, 'date', 'dates')} selected
        </p>
        <div className="mt-2 flex max-h-60 flex-wrap gap-1.5 overflow-y-auto">
          {offer.dates.map((date) => {
            const label = formatDay(date);
            return (
              <button
                type="button"
                key={date}
                aria-label={`Remove ${label}`}
                onClick={() => {
                  update(removeMarketDate(offer, date));
                  setAdded('');
                }}
                className="flex min-h-11 items-center gap-1 rounded-lg border px-2.5 text-sm hover:bg-muted"
              >
                {label}
                <X aria-hidden className="size-4" />
              </button>
            );
          })}
        </div>
      </div>
    </SectionCard>
  );
}

/** Preserve cents while editing decimal text. A cleared price must be explicitly re-entered, including zero. */
function Money({ label, cents, change }: { label: string; cents: number; change: (value: number) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const initial = Number.isFinite(cents) ? (cents / 100).toFixed(2) : '';
  return (
    <Field label={label}>
      {(control) => (
        <TextInput
          {...control}
          required
          type="text"
          inputMode="decimal"
          value={editing ?? initial}
          placeholder="0.00"
          onBlur={() => setEditing(null)}
          onChange={(event) => {
            const raw = event.target.value;
            if (!/^\d{0,6}(\.\d{0,2})?$/.test(raw)) return;
            setEditing(raw);
            change(!raw || raw === '.' ? NaN : Math.round(Number(raw) * 100));
          }}
        />
      )}
    </Field>
  );
}

function SoldOut({ dates, selected, change }: { dates: string[]; selected: string[]; change: (dates: string[]) => void }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
        Sold out on {selected.length} of {dates.length} dates
      </summary>
      <p className="text-xs text-muted-foreground">Block new requests for these dates.</p>
      <div className="grid max-h-52 grid-cols-1 overflow-y-auto sm:grid-cols-2">
        {dates.map((date) => (
          <label key={date} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(date)}
              className="size-4 accent-green-700"
              onChange={(event) => change(event.target.checked ? [...selected, date].sort() : selected.filter((d) => d !== date))}
            />
            {formatDay(date)}
          </label>
        ))}
      </div>
    </details>
  );
}

export function OfferFields(props: Props) {
  const { offer, update } = props;
  const automatic = [offer.autoDates && 'dates', offer.autoProducts && 'products'].filter(Boolean).join(' and ');
  const editType = (index: number, patch: Partial<SeasonOffer['types'][number]>) =>
    update({ types: offer.types.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const editPlan = (index: number, patch: Partial<SeasonOffer['plans'][number]>) =>
    update({ plans: offer.plans.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  return (
    <>
      <Dates {...props} />
      <SectionCard title="Vendor types and fees" description="Estimates in USD. No payments collected.">
        {offer.types.map((row, index) => (
          <div key={index} className="grid gap-2 border-b pb-3 sm:grid-cols-[1fr_2fr]">
            <div className="flex items-end gap-2">
              <Field label={`Vendor type ${index + 1}`} className="flex-1" path={`types.${index}.name`}>
                {(control) => (
                  <TextInput
                    {...control}
                    maxLength={80}
                    value={row.name}
                    placeholder="Food truck"
                    onChange={(e) => editType(index, { name: e.target.value })}
                  />
                )}
              </Field>
              {offer.types.length > 1 && (
                <RemoveButton
                  label={`Remove vendor type ${index + 1}`}
                  onClick={() => update({ types: offer.types.filter((_, i) => i !== index) })}
                />
              )}
            </div>
            <div className="grid grid-cols-2 items-end gap-3">
              <Money label="Review fee ($)" cents={row.reviewCents} change={(reviewCents) => editType(index, { reviewCents })} />
              <Money label="Per stall, per day ($)" cents={row.dailyCents} change={(dailyCents) => editType(index, { dailyCents })} />
            </div>
            {offer.dates.length > 0 && (
              <div className="sm:col-span-2">
                <SoldOut dates={offer.dates} selected={row.soldOut} change={(soldOut) => editType(index, { soldOut })} />
              </div>
            )}
          </div>
        ))}
        <AddButton
          count={offer.types.length}
          max={30}
          onClick={() => update({ types: [...offer.types, { name: '', reviewCents: 0, dailyCents: 0, soldOut: [] }] })}
        >
          Add vendor type
        </AddButton>
        <Money
          label="Season membership on approval ($)"
          cents={offer.membershipCents}
          change={(membershipCents) => update({ membershipCents })}
        />
      </SectionCard>
      <SectionCard title="Payment plans" description="One discount per day, regardless of stall count.">
        {offer.plans.map((plan, index) => (
          <div key={index} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
              <Field label={`Plan ${index + 1}`} path={`plans.${index}.name`}>
                {(control) => (
                  <TextInput
                    {...control}
                    maxLength={80}
                    value={plan.name}
                    placeholder="Monthly"
                    onChange={(e) => editPlan(index, { name: e.target.value })}
                  />
                )}
              </Field>
              <Money label="Discount per day ($)" cents={plan.discountCents} change={(discountCents) => editPlan(index, { discountCents })} />
            </div>
            {offer.plans.length > 1 && (
              <RemoveButton label={`Remove plan ${index + 1}`} onClick={() => update({ plans: offer.plans.filter((_, i) => i !== index) })} />
            )}
          </div>
        ))}
        <AddButton count={offer.plans.length} max={12} onClick={() => update({ plans: [...offer.plans, { name: '', discountCents: 0 }] })}>
          Add plan
        </AddButton>
      </SectionCard>
      <SectionCard title="Rules and signature">
        <Field label="Handbook URL" optional path="handbook">
          {(control) => (
            <TextInput
              {...control}
              type="url"
              maxLength={2048}
              placeholder="https://"
              value={offer.handbook}
              onChange={(e) => update({ handbook: e.target.value })}
            />
          )}
        </Field>
        <Field label="Vendor agreement" path="agreement" hint="Required to publish. Vendors sign when applying.">
          {(control) => (
            <TextArea {...control} maxLength={12000} value={offer.agreement} onChange={(e) => update({ agreement: e.target.value })} />
          )}
        </Field>
      </SectionCard>
      <details id="stall-options" className="scroll-mt-16 border-t pt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold">
          Stall options
          <span className="ml-2 text-sm font-normal break-words text-muted-foreground">
            {offer.stalls.length === 1 ? offer.stalls[0] : plural(offer.stalls.length, 'space', 'spaces')}
          </span>
        </summary>
        <div className="grid gap-3 pt-2">
          {offer.stalls.map((name, index) => (
            <div key={index} className="flex items-end gap-2">
              <Field label={`Space ${index + 1}`} className="flex-1" path={`stalls.${index}`}>
                {(control) => (
                  <TextInput
                    {...control}
                    maxLength={80}
                    value={name}
                    placeholder="10 × 10 ft"
                    onChange={(e) => update({ stalls: offer.stalls.map((n, i) => (i === index ? e.target.value : n)) })}
                  />
                )}
              </Field>
              {offer.stalls.length > 1 && (
                <RemoveButton
                  label={`Remove space ${index + 1}`}
                  onClick={() => update({ stalls: offer.stalls.filter((_, i) => i !== index) })}
                />
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {['10 × 10 ft', '10 × 15 ft', '10 × 20 ft', 'Trailer under 20 ft', 'Food truck']
              .filter((label) => !offer.stalls.includes(label))
              .map((label) => (
                <Button
                  type="button"
                  key={label}
                  variant="outline"
                  disabled={offer.stalls.length >= 30}
                  onClick={() => update({ stalls: [...offer.stalls, label] })}
                >
                  + {label}
                </Button>
              ))}
          </div>
          <AddButton count={offer.stalls.length} max={30} onClick={() => update({ stalls: [...offer.stalls, ''] })}>
            Add space
          </AddButton>
        </div>
      </details>
      <details className="border-t pt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold">
          Review policy
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {automatic ? 'Auto-approve ' + automatic : 'Manual'}
          </span>
        </summary>
        <p className="text-sm text-muted-foreground">You always approve the business separately.</p>
        {(['autoDates', 'autoProducts'] as const).map((key) => (
          <label key={key} className="flex min-h-11 items-center justify-between gap-4 text-sm font-medium">
            Automatically approve requested {key === 'autoDates' ? 'dates' : 'products'}
            <Switch className="data-[state=checked]:bg-green-700" checked={offer[key]} onCheckedChange={(value) => update({ [key]: value })} />
          </label>
        ))}
      </details>
      <details className="border-t pt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold">Welcome and confirmation messages</summary>
        <div className="grid gap-4 py-3">
          <Field label="Welcome" path="welcome" optional>
            {(control) => <TextArea {...control} maxLength={4000} value={offer.welcome} onChange={(e) => update({ welcome: e.target.value })} />}
          </Field>
          <Field label="After submission" path="confirmation" optional>
            {(control) => (
              <TextArea {...control} maxLength={4000} value={offer.confirmation} onChange={(e) => update({ confirmation: e.target.value })} />
            )}
          </Field>
        </div>
      </details>
    </>
  );
}
