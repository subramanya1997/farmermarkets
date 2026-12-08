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
import { cn } from '@/lib/utils';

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
  initial,
  windowText,
}: {
  slug: string;
  /** Null saves to the current season; otherwise the upcoming season's id. */
  seasonId: string | null;
  initial: SeasonDetailsValues;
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

  const changed = fingerprint(values) !== baseline;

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
      const result = await saveSeasonDetailsAction(slug, seasonId, payload);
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

  const dateField = (key: Exclude<keyof SeasonDetailsValues, 'name'>, label: string, hint?: string) => (
    <Field label={label} optional path={key} hint={hint}>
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
        <SectionCard title="Season" description="Vendors see the name and dates when they apply.">
          <Field label="Name" path="name" hint="For example, 2027 season or Summer market.">
            {(control) => (
              <TextInput {...control} value={values.name} maxLength={MAX_NAME} onChange={(event) => set('name', event.target.value)} />
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('starts_on', 'First market day')}
            {dateField('ends_on', 'Last market day')}
          </div>
        </SectionCard>

        <SectionCard title="Applications" description="When vendors can apply for this season.">
          <p aria-live="polite" className="text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">
            {windowText}
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('applications_open_on', 'Applications open on', 'Leave empty to take applications any time.')}
            {dateField('applications_close_on', 'Applications close on', 'Leave empty to keep them open.')}
          </div>
        </SectionCard>

        <div className="flex flex-col gap-3" aria-live="polite">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {notice && !changed ? <FormAlert tone="success">{notice}</FormAlert> : null}
          <Button type="submit" disabled={!changed || isPending} className={cn(PRIMARY_BUTTON, 'sm:h-11')}>
            {isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
            {isPending ? 'Saving' : 'Save season'}
          </Button>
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
