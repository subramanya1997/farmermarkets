'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldErrorsContext, SectionCard, TextInput } from '@/components/vendor/fields';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { saveSeasonDetailsAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import { seasonDetailsSchema } from '@/lib/seasonRules';
import { useTabChanges } from './SeasonTabs';

export interface SeasonDetailsValues {
  name: string;
  starts_on: string;
  ends_on: string;
  applications_open_on: string;
  applications_close_on: string;
}

const MAX_NAME = 60;

function fingerprint(values: SeasonDetailsValues): string {
  return JSON.stringify([values.name.trim(), values.starts_on, values.ends_on, values.applications_open_on, values.applications_close_on]);
}

/** A season's name, market days and application window. */
export function SeasonDetailsForm({
  slug,
  seasonId,
  version,
  initial,
  suggestedYear,
  windowText,
}: {
  slug: string;
  /** Null until the default current season is saved. */
  seasonId: string | null;
  version: number;
  initial: SeasonDetailsValues;
  suggestedYear: number;
  /** The saved application window in one sentence. */
  windowText: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<SeasonDetailsValues>(initial);
  const [baseline, setBaseline] = useState(() => fingerprint(initial));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const year = Number(values.name.match(/\b20\d{2}\b/)?.[0] ?? suggestedYear);
  const changed = fingerprint(values) !== baseline;
  useTabChanges('season', changed || isPending);

  function set<K extends keyof SeasonDetailsValues>(key: K, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  function save() {
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const payload = { ...values, name: values.name.trim() };
    const checked = seasonDetailsSchema.safeParse(payload);
    if (!checked.success) {
      const errors: Record<string, string> = {};
      for (const issue of checked.error.issues) errors[issue.path.join('.')] ??= issue.message;
      setFieldErrors(errors);
      setError('Some fields need a fix before you save.');
      return;
    }
    startTransition(async () => {
      const result = await saveSeasonDetailsAction(slug, seasonId, payload, version);
      if (!result.ok) {
        const errors: Record<string, string> = {};
        for (const issue of result.fieldErrors ?? []) errors[issue.path] ??= issue.message;
        setFieldErrors(errors);
        setError(result.error);
        return;
      }
      setValues(payload);
      setBaseline(fingerprint(payload));
      setNotice(result.message ?? 'Season saved.');
      router.refresh();
    });
  }

  const dateField = (key: Exclude<keyof SeasonDetailsValues, 'name'>, label: string) => (
    <Field label={label} optional={key.startsWith('applications_')} path={key}>
      {(control) => <TextInput {...control} type="date" value={values[key]} onChange={(event) => set(key, event.target.value)} />}
    </Field>
  );

  return (
    <FieldErrorsContext.Provider value={fieldErrors}>
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="grid gap-4">
          <Field label="Season name" path="name">
            {(control) => (
              <TextInput {...control} value={values.name} maxLength={MAX_NAME} onChange={(event) => set('name', event.target.value)} />
            )}
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={() => {
              set('starts_on', `${year}-01-01`);
              set('ends_on', `${year}-12-31`);
            }}>
              Use full year · {year}
            </Button>
            {(!values.starts_on || !values.ends_on) && <p className="text-sm text-muted-foreground">Both dates are required to publish.</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('starts_on', 'First market day')}
            {dateField('ends_on', 'Last market day')}
          </div>
        </div>

        <SectionCard title="Application window" description={windowText}>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('applications_open_on', 'Applications open on')}
            {dateField('applications_close_on', 'Applications close on')}
          </div>
        </SectionCard>

        <div className="flex flex-col gap-3 empty:hidden" aria-live="polite">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {notice && !changed ? <FormAlert tone="success">{notice}</FormAlert> : null}
          {(changed || isPending || !initial.starts_on || !initial.ends_on) && (
            <Button type="submit" disabled={!changed || isPending} className={PRIMARY_BUTTON}>
              {isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
              {isPending ? 'Saving' : 'Save season'}
            </Button>
          )}
        </div>
      </form>
      <LeaveGuard
        when={changed}
        title="Leave without saving?"
        description="Your season changes are not saved yet. They will be lost if you leave this page."
      />
    </FieldErrorsContext.Provider>
  );
}
