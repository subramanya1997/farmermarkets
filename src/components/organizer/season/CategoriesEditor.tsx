'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Field, FieldErrorsContext, GREEN_CHECK, SectionCard, TextInput } from '@/components/vendor/fields';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { saveSeasonCategoriesAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { MAX_CAP, seasonCategoriesSchema, type ProductCode, type SeasonCategories } from '@/lib/seasonRules';
import { cn } from '@/lib/utils';

interface State {
  /** True: every category is welcome (`limited: false`). */
  all: boolean;
  /** Picked categories, used while `all` is off. */
  allowed: ProductCode[];
  /** Limit per category as typed; empty means no limit. */
  caps: Partial<Record<ProductCode, string>>;
}

function initialState(categories: SeasonCategories): State {
  const caps: State['caps'] = {};
  for (const code of PRODUCT_CODES) {
    const cap = categories.caps[code];
    if (cap !== undefined) caps[code] = String(cap);
  }
  return {
    all: !categories.limited,
    // Switching "every category" off starts from everything ticked, so it is easy to drop a few.
    allowed: categories.limited ? PRODUCT_CODES.filter((code) => categories.allowed.includes(code)) : [...PRODUCT_CODES],
    caps,
  };
}

function taken(state: State): ProductCode[] {
  return state.all ? [...PRODUCT_CODES] : PRODUCT_CODES.filter((code) => state.allowed.includes(code));
}

/** What counts as a change: only what would be saved. */
function fingerprint(state: State): string {
  const codes = taken(state);
  return JSON.stringify([state.all, state.all ? [] : codes, codes.map((code) => state.caps[code]?.trim() ?? '')]);
}

function parseCap(raw: string | undefined): number | null | 'bad' {
  const text = raw?.trim() ?? '';
  if (!text) return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= MAX_CAP ? value : 'bad';
}

/** Which product categories the season takes, and an optional limit for each. */
export function CategoriesEditor({
  slug,
  seasonId,
  categories,
  approved,
}: {
  slug: string;
  /** Null saves to the current season; otherwise the upcoming season's id. */
  seasonId: string | null;
  categories: SeasonCategories;
  /** Approved vendors per category this season. */
  approved: Partial<Record<ProductCode, number>>;
}) {
  const router = useRouter();
  const switchId = useId();
  const [state, setState] = useState<State>(() => initialState(categories));
  const [baseline, setBaseline] = useState(() => fingerprint(initialState(categories)));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const changed = fingerprint(state) !== baseline;
  const takenCodes = new Set(taken(state));

  function update(next: (current: State) => State) {
    setState(next);
    setNotice(null);
  }

  function toggle(code: ProductCode, on: boolean) {
    update((current) => ({
      ...current,
      allowed: on ? PRODUCT_CODES.filter((item) => item === code || current.allowed.includes(item)) : current.allowed.filter((item) => item !== code),
    }));
  }

  function save() {
    setError(null);
    setNotice(null);
    setFieldErrors({});

    const codes = taken(state);
    const errors: Record<string, string> = {};
    const caps: Partial<Record<ProductCode, number>> = {};
    for (const code of codes) {
      const cap = parseCap(state.caps[code]);
      if (cap === 'bad') errors[`caps.${code}`] = `Use a whole number from 1 to ${MAX_CAP}, or leave it empty.`;
      else if (cap !== null) caps[code] = cap;
    }
    if (!state.all && codes.length === 0) errors.allowed = 'Pick at least one category, or take every category.';
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError(errors.allowed ?? 'Some limits need a fix before you save.');
      return;
    }

    const payload = { limited: !state.all, allowed: state.all ? [] : codes, caps };
    const checked = seasonCategoriesSchema.safeParse(payload);
    if (!checked.success) {
      setError(`Check the limits: each one is a whole number from 1 to ${MAX_CAP}.`);
      return;
    }

    startTransition(async () => {
      const result = await saveSeasonCategoriesAction(slug, seasonId, payload);
      if (!result.ok) {
        const serverErrors: Record<string, string> = {};
        for (const issue of result.fieldErrors ?? []) serverErrors[issue.path] ??= issue.message;
        setFieldErrors(serverErrors);
        setError(result.error);
        return;
      }
      setBaseline(fingerprint(state));
      setNotice(result.message ?? 'Categories saved.');
      router.refresh();
    });
  }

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
        <SectionCard
          title="Categories"
          description="What vendors can sell at your market this season. A limit is the most vendors you approve in a category; leave it empty for no limit."
        >
          <div className="flex min-h-11 items-center justify-between gap-4">
            <Label htmlFor={switchId} className="flex min-w-0 flex-col items-start gap-0.5 leading-5">
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Take every category</span>
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                {state.all ? 'Vendors can apply whatever they sell.' : 'Vendors can only apply in the categories you pick.'}
              </span>
            </Label>
            <Switch
              id={switchId}
              checked={state.all}
              onCheckedChange={(checked) => update((current) => ({ ...current, all: checked }))}
              className="origin-right scale-125 data-[state=checked]:bg-green-700 dark:data-[state=checked]:bg-green-600"
            />
          </div>

          <ul className="flex flex-col divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {PRODUCT_CODES.map((code) => (
              <CategoryRow
                key={code}
                code={code}
                showCheckbox={!state.all}
                checked={takenCodes.has(code)}
                cap={state.caps[code] ?? ''}
                approved={approved[code] ?? 0}
                onToggle={(on) => toggle(code, on)}
                onCap={(value) => update((current) => ({ ...current, caps: { ...current.caps, [code]: value } }))}
              />
            ))}
          </ul>
        </SectionCard>

        <div className="flex flex-col gap-3" aria-live="polite">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {notice && !changed ? <FormAlert tone="success">{notice}</FormAlert> : null}
          <Button type="submit" disabled={!changed || isPending} className={cn(PRIMARY_BUTTON, 'sm:h-11')}>
            {isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
            {isPending ? 'Saving' : 'Save categories'}
          </Button>
        </div>
      </form>
      <LeaveGuard
        when={changed}
        title="Leave without saving?"
        description="Your category changes are not saved yet. They will be lost if you leave this page."
      />
    </FieldErrorsContext.Provider>
  );
}

function CategoryRow({
  code,
  showCheckbox,
  checked,
  cap,
  approved,
  onToggle,
  onCap,
}: {
  code: ProductCode;
  showCheckbox: boolean;
  checked: boolean;
  cap: string;
  approved: number;
  onToggle: (on: boolean) => void;
  onCap: (value: string) => void;
}) {
  const checkId = useId();
  const label = PRODUCT_LABELS[code];
  const limit = parseCap(cap);
  const full = typeof limit === 'number' && approved >= limit;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-3">
        {showCheckbox ? (
          <>
            <Checkbox id={checkId} checked={checked} onCheckedChange={(value) => onToggle(value === true)} className={cn('size-5', GREEN_CHECK)} />
            <Label htmlFor={checkId} className="min-h-11 min-w-0 flex-1 cursor-pointer text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">
              {label}
            </Label>
          </>
        ) : (
          <span className="min-w-0 text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">{label}</span>
        )}
      </div>
      {checked ? (
        <div className="flex items-end gap-3">
          <p className="pb-3 text-xs whitespace-nowrap text-zinc-600 tabular-nums dark:text-zinc-400">
            {approved} approved
            {full ? (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">Full</span>
            ) : null}
          </p>
          <Field
            label={
              <>
                Limit<span className="sr-only"> for {label}</span>
              </>
            }
            path={`caps.${code}`}
            className="w-28"
          >
            {(control) => (
              <TextInput
                {...control}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_CAP}
                step={1}
                placeholder="None"
                value={cap}
                onChange={(event) => onCap(event.target.value)}
              />
            )}
          </Field>
        </div>
      ) : null}
    </li>
  );
}
