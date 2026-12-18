'use client';

import { AddressPin } from '@/components/AddressPin';
import { lookupAddress } from '@/lib/addressPin';
import { useId } from 'react';
import type { ListingEdits } from '@/lib/listingEdits';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { Field, FieldError, GREEN_CHECK, SectionCard, TextArea, TextInput, useFieldError } from '../fields';

/**
 * The market's name, street address and map pin. Admins publish these
 * directly; organizers suggest changes that always wait for review.
 * City and state stay read-only because they decide the city page URL.
 */

type Identity = NonNullable<ListingEdits['identity']>;
type Location = NonNullable<ListingEdits['location']>;

export function IdentitySection({
  value,
  onChange,
}: {
  value: Identity | undefined;
  onChange: (next: Identity) => void;
}) {
  return (
    <SectionCard id="section-identity" title="Market name" description="Shown as the page title, in search results and on maps.">
      <Field label="Name" path="identity.name">
        {(control) => (
          <TextInput
            {...control}
            maxLength={150}
            autoComplete="off"
            value={value?.name ?? ''}
            onChange={(event) => onChange({ ...value, name: event.target.value })}
          />
        )}
      </Field>
      <Field label="Run by" optional path="identity.operator_name" hint="The organization that runs the market, if it has one.">
        {(control) => (
          <TextInput
            {...control}
            maxLength={150}
            autoComplete="organization"
            value={value?.operator_name ?? ''}
            onChange={(event) => onChange({ name: value?.name ?? '', ...value, operator_name: event.target.value })}
          />
        )}
      </Field>
    </SectionCard>
  );
}

export function LocationSection({
  value,
  onChange,
  city,
  state,
  cityNote = 'City and state decide which city page lists this market, so they cannot be changed here.',
}: {
  value: Location | undefined;
  onChange: (next: Location) => void;
  city?: string;
  state?: string;
  /** The line under city and state explaining why they are read-only. */
  cityNote?: string;
}) {
  const location: Location = value ?? {};
  const set = (patch: Partial<Location>) => onChange({ ...location, ...patch });

  const pinError = useFieldError('location.coordinates');
  const mapId = useId();

  return (
    <SectionCard id="section-location" title="Address and map pin">
      <Field label="Street address" optional path="location.address">
        {(control) => (
          <TextInput
            {...control}
            maxLength={200}
            autoComplete="off"
            value={location.address ?? ''}
            onChange={(event) => set({ address: event.target.value })}
          />
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm leading-5 font-medium text-zinc-900 dark:text-zinc-100">City and state</span>
          {/* Read-only, so plain text rather than a field that looks editable. */}
          <p className="flex min-h-11 items-center text-sm break-words text-zinc-700 dark:text-zinc-300">
            {[city, state].filter(Boolean).join(', ') || 'Not set'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{cityNote}</p>
        </div>
        <Field label="ZIP code" optional path="location.zip_code">
          {(control) => (
            <TextInput
              {...control}
              inputMode="numeric"
              maxLength={20}
              autoComplete="off"
              value={location.zip_code ?? ''}
              onChange={(event) => set({ zip_code: event.target.value })}
            />
          )}
        </Field>
      </div>

      <AddressPin
        address={lookupAddress(location.address ?? '', city, state, location.zip_code)}
        pin={location.coordinates}
        hidden={location.suppress_map}
        onChange={(coordinates) => set({ coordinates })}
      />
      <FieldError message={pinError} />

      <Field
        label="Location note"
        optional
        path="location.location_description"
        hint="Where to find the stalls, for example: in the library parking lot off Main Street."
      >
        {(control) => (
          <TextArea
            {...control}
            rows={2}
            maxLength={400}
            className="min-h-16"
            value={location.location_description ?? ''}
            onChange={(event) => set({ location_description: event.target.value })}
          />
        )}
      </Field>

      <div className="flex items-start gap-3">
        <Checkbox
          id={mapId}
          className={cn('mt-0.5', GREEN_CHECK)}
          checked={Boolean(location.suppress_map)}
          onCheckedChange={(checked) => set({ suppress_map: checked === true })}
        />
        <Label htmlFor={mapId} className="flex-col items-start gap-0.5 leading-5 font-normal">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">Hide the map on the public page</span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            For markets without a fixed spot, or when the pin cannot be trusted.
          </span>
        </Label>
      </div>
    </SectionCard>
  );
}
