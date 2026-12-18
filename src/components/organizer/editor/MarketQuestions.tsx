'use client';

import Link from 'next/link';
import { AddressPin } from '@/components/AddressPin';
import { lookupAddress } from '@/lib/addressPin';
import { WEEKDAYS, type ListingEdits, type ListingSection } from '@/lib/listingEdits';
import type { MarketQuestion } from '@/lib/marketOnboarding';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, FieldGroup, TextArea, TextInput } from './fields';
import { WEEKDAY_LONG, WEEKDAY_SHORT } from './labels';

type Hours = NonNullable<ListingEdits['schedules']>[number];

export function MarketQuestions({ slug, place, questions, edits, setSection, dirty, sending, openEditor }: {
  slug: string;
  place?: { city?: string; state?: string };
  questions: MarketQuestion[];
  edits: ListingEdits;
  setSection: <S extends ListingSection>(section: S, value: ListingEdits[S]) => void;
  dirty: boolean;
  sending: boolean;
  openEditor: () => void;
}) {
  const hours = edits.schedules?.[0] ?? { weekdays: [], opens: '', closes: '' };
  function changeHours(patch: Partial<Hours>) {
    const next = { ...hours, ...patch };
    setSection('schedules', next.weekdays.length || next.opens || next.closes ? [next] : undefined);
  }

  const contact = edits.contact ?? { websites: [], emails: [], phone_numbers: [], social_profiles: [] };
  return (
    <section aria-labelledby="quick-details" className="border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 id="quick-details" tabIndex={-1} className="outline-none text-lg font-semibold tracking-tight">Finish your listing</h2>
        {!dirty ? (
          <Link href={`/dashboard?market=${slug}`} className="inline-flex min-h-11 items-center text-sm font-medium text-green-700 hover:underline dark:text-green-400">
            Skip for now
          </Link>
        ) : null}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Optional details for shoppers.</p>
      <fieldset disabled={sending} className="mt-5 min-w-0 space-y-5">
        {questions.includes('address') ? (
          <Field label="Where is the market?" path="location.address">
            {(control) => (
              <TextInput {...control} placeholder="Street address" autoComplete="off" maxLength={200}
                value={edits.location?.address ?? ''}
                onChange={(event) => setSection('location', { ...edits.location, address: event.target.value })} />
            )}
          </Field>
        ) : null}
        {!edits.location?.suppress_map && edits.location?.address?.trim() && (
          <div className="space-y-1">
            {!questions.includes('address') && <p className="text-sm wrap-anywhere">{edits.location.address}</p>}
            <AddressPin
              address={lookupAddress(edits.location.address, place?.city, place?.state, edits.location.zip_code)}
              pin={edits.location.coordinates}
              onChange={(coordinates) => setSection('location', { ...edits.location, coordinates })}
            />
          </div>
        )}
        {questions.includes('hours') ? (
          <div className="space-y-3">
            <FieldGroup legend="When are you open each week?" path="schedules.0.weekdays">
              <ChipGroup options={WEEKDAYS} labels={WEEKDAY_LONG} short={WEEKDAY_SHORT}
                value={hours.weekdays} onChange={(weekdays) => changeHours({ weekdays })} />
            </FieldGroup>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Opens" path="schedules.0.opens">
                {(control) => <TextInput {...control} type="time" value={hours.opens} onChange={(event) => changeHours({ opens: event.target.value })} />}
              </Field>
              <Field label="Closes" path="schedules.0.closes">
                {(control) => <TextInput {...control} type="time" value={hours.closes} onChange={(event) => changeHours({ closes: event.target.value })} />}
              </Field>
            </div>
          </div>
        ) : null}
        {questions.includes('website') ? (
          <Field label="What’s the market website?" path="contact.websites.0">
            {(control) => (
              <TextInput {...control} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false}
                placeholder="yourmarket.org" maxLength={500} value={contact.websites[0] ?? ''}
                onChange={(event) => setSection('contact', { ...contact, websites: [event.target.value] })} />
            )}
          </Field>
        ) : null}
        {questions.includes('description') ? (
          <Field label="What can shoppers find here?" path="about.description">
            {(control) => (
              <TextArea {...control} placeholder="Describe your market in a sentence or two." rows={3}
                className="min-h-20" maxLength={1500} value={edits.about?.description ?? ''}
                onChange={(event) => setSection('about', { ...edits.about, description: event.target.value })} />
            )}
          </Field>
        ) : null}
      </fieldset>
      <Button type="button" disabled={sending} variant="link" className="mt-2 h-11 px-0 text-green-700 dark:text-green-400" onClick={openEditor}>
        Open full editor
      </Button>
    </section>
  );
}
