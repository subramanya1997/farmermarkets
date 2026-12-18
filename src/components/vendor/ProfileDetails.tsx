'use client';

import { SOCIAL_PLATFORMS } from '@/lib/listingEdits';
import { SOCIAL_LABELS } from '@/components/organizer/editor/labels';
import type { VendorProfile } from '@/lib/vendorProfile';
import { AddButton, Field, FieldGroup, RemoveButton, SelectInput, StringList, TextArea, TextInput, optionsFrom } from './fields';

export interface DetailForm {
  items: string[];
  description: string;
  website: string;
  social_profiles: VendorProfile['social_profiles'];
}

export interface DetailProps {
  form: DetailForm;
  update: <K extends keyof DetailForm>(key: K, value: DetailForm[K]) => void;
}

const MAX_ITEMS = 20;
const MAX_SOCIAL = 6;
const MAX_ABOUT = 1200;
const SOCIAL_OPTIONS = optionsFrom(SOCIAL_PLATFORMS, SOCIAL_LABELS);

export function AboutFields({ form, update }: DetailProps) {
  const aboutLeft = MAX_ABOUT - form.description.length;
  return (
    <>
      <div id="about" className="scroll-mt-16">
        <Field
          label="About"
          optional
          path="description"
          hint={<span aria-live="polite">{aboutLeft >= 0 ? `${aboutLeft} characters left.` : `${-aboutLeft} characters over the limit.`}</span>}
        >
          {(control) => (
            <TextArea
              {...control}
              value={form.description}
              rows={6}
              maxLength={MAX_ABOUT}
              placeholder="We are a family farm in the hills outside town. We grow over 40 kinds of vegetables without sprays."
              onChange={(event) => update('description', event.target.value)}
            />
          )}
        </Field>
      </div>
      <FieldGroup legend="Specialties" hint="Up to 20, like sourdough or heirloom tomatoes." path="items">
        <StringList
          values={form.items}
          onChange={(next) => update('items', next)}
          max={MAX_ITEMS}
          pathPrefix="items"
          addLabel="Add a specialty"
          itemLabel={(index) => `Specialty ${index + 1}`}
          inputProps={{ maxLength: 60, placeholder: 'Sourdough' }}
        />
      </FieldGroup>
    </>
  );
}

export function LinkFields({ form, update }: DetailProps) {
  return (
    <>
      <Field label="Website" optional path="website">
        {(control) => (
          <TextInput
            {...control}
            type="url"
            inputMode="url"
            autoComplete="url"
            value={form.website}
            maxLength={500}
            placeholder="https://greengatefarm.com"
            onChange={(event) => update('website', event.target.value)}
          />
        )}
      </Field>

      <FieldGroup legend="Social profiles" hint={`Up to ${MAX_SOCIAL}.`} path="social_profiles">
        <ul className="flex flex-col gap-4">
          {form.social_profiles.map((row, index) => (
            // One line per profile: site, link, remove. The site drops above the link on phones.
            <li key={index} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <Field label={<span className="sr-only">Site</span>} className="gap-0" path={`social_profiles.${index}.platform`}>
                  {(control) => (
                    <SelectInput
                      {...control}
                      value={row.platform}
                      options={SOCIAL_OPTIONS}
                      onChange={(platform) =>
                        platform &&
                        update(
                          'social_profiles',
                          form.social_profiles.map((item, i) => (i === index ? { ...item, platform } : item)),
                        )
                      }
                    />
                  )}
                </Field>
                <Field
                  label={<span className="sr-only">{`${SOCIAL_LABELS[row.platform]} link`}</span>}
                  className="gap-0"
                  path={`social_profiles.${index}.url`}
                >
                  {(control) => (
                    <TextInput
                      {...control}
                      type="url"
                      inputMode="url"
                      value={row.url}
                      maxLength={500}
                      placeholder="https://instagram.com/greengatefarm"
                      onChange={(event) =>
                        update(
                          'social_profiles',
                          form.social_profiles.map((item, i) => (i === index ? { ...item, url: event.target.value } : item)),
                        )
                      }
                    />
                  )}
                </Field>
              </div>
              <RemoveButton
                label={`Remove ${SOCIAL_LABELS[row.platform]} profile`}
                onClick={() =>
                  update(
                    'social_profiles',
                    form.social_profiles.filter((_, i) => i !== index),
                  )
                }
              />
            </li>
          ))}
        </ul>
        <AddButton
          onClick={() => {
            const used = new Set(form.social_profiles.map((row) => row.platform));
            const platform = SOCIAL_PLATFORMS.find((code) => !used.has(code) && code !== 'other') ?? 'other';
            update('social_profiles', [...form.social_profiles, { platform, url: '' }]);
          }}
          count={form.social_profiles.length}
          max={MAX_SOCIAL}
        >
          Add a social profile
        </AddButton>
      </FieldGroup>
    </>
  );
}
