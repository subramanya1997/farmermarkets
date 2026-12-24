'use client';

import { MapPin } from 'lucide-react';
import { AddressPin } from '@/components/AddressPin';
import { lookupAddress, type Pin } from '@/lib/addressPin';
import { Field, TextInput, useFieldError } from './fields';
import { Button } from '@/components/ui/button';

export type LocationDraft = { address: string; locality: string; coordinates?: Pin };
export type LocationHint = { place: string; zip?: string | null; center?: Pin };

export function VendorLocation({ value, hint, onChange }: {
  value?: LocationDraft;
  hint?: LocationHint;
  onChange: (location?: LocationDraft) => void;
}) {
  const error = useFieldError('location.coordinates');
  const locality = [hint?.place, hint?.zip].filter(Boolean).join(' ');
  return (
    <section id="location" className="min-w-0 scroll-mt-16 space-y-3 border-y py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <MapPin className="size-4" aria-hidden />Public location
          <span className="font-normal text-zinc-500">(optional)</span>
        </h2>
        <Button type="button" variant="outline"
          onClick={() => onChange(value ? undefined : { address: '', locality })}>
          {value ? 'Remove location' : 'Add map pin'}
        </Button>
      </div>
      {value ? (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Only add a place shoppers can visit. The address and pin appear on your page if you publish a public profile.
          </p>
          <Field label="Street address" path="location.address">
            {(control) => <TextInput {...control} autoComplete="off" maxLength={200} value={value.address}
              placeholder="123 Main Street" onChange={(event) => onChange({ ...value, address: event.target.value, coordinates: undefined })} />}
          </Field>
          <Field label="City, state or province, and postal code" path="location.locality">
            {(control) => <TextInput {...control} autoComplete="off" maxLength={150} value={value.locality}
              placeholder="Davis, CA 95616" onChange={(event) => onChange({ ...value, locality: event.target.value, coordinates: undefined })} />}
          </Field>
          <div tabIndex={-1} data-field-error={error ? '' : undefined}>
            {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">Enter a street address or tap the map to place a pin.</p>}
            <AddressPin
              address={value.address.trim().length >= 3 && value.locality.trim() ? lookupAddress(value.address, value.locality) : ''}
              center={hint?.center}
              pin={value.coordinates}
              onChange={(coordinates) => onChange({ ...value, coordinates })}
            />
          </div>
        </>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Add a farm stand, shop or public pickup spot. Leave this blank if you only sell at markets.</p>
      )}
    </section>
  );
}
