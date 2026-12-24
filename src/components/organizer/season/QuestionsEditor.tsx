'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AddButton,
  Field,
  FieldError,
  FieldErrorsContext,
  RemoveButton,
  SectionCard,
  SelectInput,
  TextInput,
  optionsFrom,
  useFieldError,
} from '@/components/vendor/fields';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { saveSeasonQuestionsAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import {
  MAX_OPTIONS,
  MAX_QUESTIONS,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  STARTER_QUESTIONS,
  questionId,
  seasonQuestionsSchema,
  type QuestionType,
  type SeasonQuestion,
} from '@/lib/seasonRules';
import { useTabChanges } from './SeasonTabs';

interface Row {
  /** Stable React key. */
  key: string;
  /** The saved id. A new question gets one from its text on its first save and keeps it: answers are stored by id. */
  id: string | null;
  type: QuestionType;
  label: string;
  help: string;
  required: boolean;
  /** Kept while the type changes, but only sent for choice questions. */
  options: string[];
}

const MAX_LABEL = 160;
const MAX_HELP = 240;
const MAX_OPTION = 80;
const TYPE_OPTIONS = optionsFrom(QUESTION_TYPES, QUESTION_TYPE_LABELS);

let nextKey = 0;
const newKey = () => `q-${(nextKey += 1)}`;

const hasChoices = (type: QuestionType) => type === 'single' || type === 'multi';

function toRows(questions: readonly SeasonQuestion[], fresh = false): Row[] {
  return questions.map((question) => ({
    key: fresh ? newKey() : question.id,
    id: question.id,
    type: question.type,
    label: question.label,
    help: question.help ?? '',
    required: question.required,
    options: question.options ? [...question.options] : [],
  }));
}

/** What counts as a change: everything the organizer can edit, in order. */
function fingerprint(rows: readonly Row[]): string {
  return JSON.stringify(
    rows.map((row) => [
      row.id ?? row.key,
      row.type,
      row.label.trim(),
      row.help.trim(),
      row.required,
      hasChoices(row.type) ? row.options.map((option) => option.trim()) : null,
    ]),
  );
}

function toQuestion(row: Row & { id: string }) {
  return {
    id: row.id,
    type: row.type,
    label: row.label,
    help: row.help,
    required: row.required,
    ...(hasChoices(row.type) ? { options: row.options } : {}),
  };
}

const ICON_BUTTON = 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100';

/** The season's application form: the questions vendors answer when they apply. */
export function QuestionsEditor({
  slug,
  seasonId,
  version,
  questions,
  edited,
}: {
  slug: string;
  /** Null until the default current season is saved. */
  seasonId: string | null;
  version: number;
  questions: SeasonQuestion[];
  /** False while the form is still the starter template. */
  edited: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => toRows(questions));
  const [baseline, setBaseline] = useState(() => fingerprint(toRows(questions)));
  // Ids this form already used, so a new question never takes the id of one removed (old answers would match it).
  const [usedIds] = useState(() => questions.map((question) => question.id));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const changed = fingerprint(rows) !== baseline;
  useTabChanges('form', changed || isPending);

  function update(next: (current: Row[]) => Row[], clearErrors = false) {
    setRows(next);
    setNotice(null);
    // Errors are keyed by position, so they no longer line up after a move or removal.
    if (clearErrors) setFieldErrors({});
  }

  function updateRow(key: string, patch: Partial<Row>) {
    update((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function setType(row: Row, type: QuestionType) {
    // A new choice question starts with two empty choices to fill in.
    const options = hasChoices(type) && row.options.length === 0 ? ['', ''] : row.options;
    updateRow(row.key, { type, options });
  }

  function move(index: number, by: -1 | 1) {
    update((current) => {
      const target = index + by;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    }, true);
  }

  function addQuestion() {
    const key = newKey();
    update((current) => [...current, { key, id: null, type: 'short', label: '', help: '', required: false, options: [] }]);
    setFocusKey(key);
  }

  const repeated = (row: Row) => (row.id === 'starter-products' || row.id === 'starter-space')
    && STARTER_QUESTIONS.some((question) => question.id === row.id && fingerprint(toRows([question])) === fingerprint([row]));

  function putStarterBack() {
    update(() => toRows(STARTER_QUESTIONS, true), true);
    setFocusKey(null);
  }

  function save() {
    setError(null);
    setNotice(null);
    setFieldErrors({});

    const taken = new Set<string>([...usedIds, ...STARTER_QUESTIONS.map((q) => q.id), ...rows.flatMap((row) => (row.id ? [row.id] : []))]);
    const withIds = rows.map((row) => {
      if (row.id) return { ...row, id: row.id };
      const id = questionId(row.label, taken);
      taken.add(id);
      return { ...row, id };
    });
    const payload = withIds.map(toQuestion);

    const checked = seasonQuestionsSchema.safeParse(payload);
    if (!checked.success) {
      const errors: Record<string, string> = {};
      for (const issue of checked.error.issues) errors[issue.path.join('.')] ??= issue.message;
      setFieldErrors(errors);
      setError(errors[''] ?? 'Some questions need a fix before you save.');
      return;
    }

    startTransition(async () => {
      const result = await saveSeasonQuestionsAction(slug, seasonId, payload, version);
      if (!result.ok) {
        const errors: Record<string, string> = {};
        for (const issue of result.fieldErrors ?? []) errors[issue.path] ??= issue.message;
        setFieldErrors(errors);
        setError(errors[''] ?? result.error);
        return;
      }
      setRows(withIds);
      setBaseline(fingerprint(withIds));
      setNotice(result.message ?? 'Form saved.');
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
        <SectionCard title="Additional questions">
          {!edited && !changed && <p className="text-sm text-muted-foreground">Edit or remove the starter questions.</p>}
          {rows.some(repeated) && (
            <div className="rounded-lg bg-muted/40 p-3 text-sm">
              The new form already asks about products and space.
              <Button type="button" variant="outline" className="mt-2 flex"
                onClick={() => update((current) => current.filter((row) => !repeated(row)), true)}>
                Remove repeated questions
              </Button>
            </div>
          )}

          {rows.length === 0 ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">No additional questions yet.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {rows.map((row, index) => (
                <li key={row.key}>
                  <QuestionRow
                    row={row}
                    index={index}
                    last={index === rows.length - 1}
                    autoFocus={focusKey === row.key}
                    onChange={(patch) => updateRow(row.key, patch)}
                    onType={(type) => setType(row, type)}
                    onMove={(by) => move(index, by)}
                    onRemove={() => update((current) => current.filter((item) => item.key !== row.key), true)}
                  />
                </li>
              ))}
            </ol>
          )}

          <AddButton onClick={addQuestion} count={rows.length} max={MAX_QUESTIONS}>
            Add a question
          </AddButton>

          <div>
            <Button type="button" variant="outline" onClick={putStarterBack}>
              Restore starter questions
            </Button>
          </div>
        </SectionCard>

        <div className="flex flex-col gap-3" aria-live="polite">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {notice && !changed ? <FormAlert tone="success">{notice}</FormAlert> : null}
          <Button type="submit" disabled={!changed || isPending} className={PRIMARY_BUTTON}>
            {isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
            {isPending ? 'Saving' : 'Save questions'}
          </Button>
        </div>
      </form>
      <LeaveGuard
        when={changed}
        title="Leave without saving?"
        description="Your form changes are not saved yet. They will be lost if you leave this page."
      />
    </FieldErrorsContext.Provider>
  );
}

function QuestionRow({
  row,
  index,
  last,
  autoFocus,
  onChange,
  onType,
  onMove,
  onRemove,
}: {
  row: Row;
  index: number;
  last: boolean;
  autoFocus: boolean;
  onChange: (patch: Partial<Row>) => void;
  onType: (type: QuestionType) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const switchId = useId();
  const name = row.label.trim() || `question ${index + 1}`;
  const choices = hasChoices(row.type);

  return (
    <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <div className="mb-2 flex items-center justify-between gap-1">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          {index + 1}. {row.label.trim() || 'New question'}
        </p>
        <Button type="button" variant="ghost" size="icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${name} up`} title="Move up" className={ICON_BUTTON}>
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${name} down`} title="Move down" className={ICON_BUTTON}>
          <ArrowDown aria-hidden="true" />
        </Button>
        <RemoveButton onClick={onRemove} label={`Remove ${name}`} />
      </div>

      <div className="flex flex-col gap-4">
        <Field label="Question" path={`${index}.label`}>
          {(control) => (
            <TextInput
              {...control}
              value={row.label}
              maxLength={MAX_LABEL}
              autoFocus={autoFocus}
              placeholder="Do you take card payments?"
              onChange={(event) => onChange({ label: event.target.value })}
            />
          )}
        </Field>

        <Field label="Answer type" path={`${index}.type`}>
          {(control) => (
            <SelectInput<QuestionType> {...control} value={row.type} options={TYPE_OPTIONS} onChange={(next) => next && onType(next)} />
          )}
        </Field>

        {choices ? <ChoicesEditor row={row} index={index} name={name} onChange={(options) => onChange({ options })} /> : null}

        <Field label="Help text" optional path={`${index}.help`}>
          {(control) => (
            <TextInput {...control} value={row.help} maxLength={MAX_HELP} onChange={(event) => onChange({ help: event.target.value })} />
          )}
        </Field>

        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor={switchId} className="flex min-w-0 flex-col items-start gap-0.5 leading-5">
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Required</span>
          </Label>
          <Switch
            id={switchId}
            checked={row.required}
            onCheckedChange={(checked) => onChange({ required: checked })}
            className="origin-right scale-125 data-[state=checked]:bg-green-700 dark:data-[state=checked]:bg-green-600"
          />
        </div>
      </div>
    </div>
  );
}

function ChoicesEditor({ row, index, name, onChange }: { row: Row; index: number; name: string; onChange: (options: string[]) => void }) {
  const error = useFieldError(`${index}.options`);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">Choices</legend>
      {row.options.map((option, optionIndex) => (
        <ChoiceRow
          key={optionIndex}
          value={option}
          label={`Choice ${optionIndex + 1} for ${name}`}
          path={`${index}.options.${optionIndex}`}
          onChange={(next) => onChange(row.options.map((item, i) => (i === optionIndex ? next : item)))}
          onRemove={() => onChange(row.options.filter((_, i) => i !== optionIndex))}
        />
      ))}
      <AddButton onClick={() => onChange([...row.options, ''])} count={row.options.length} max={MAX_OPTIONS}>
        Add a choice
      </AddButton>
      <FieldError message={error} />
    </fieldset>
  );
}

function ChoiceRow({
  value,
  label,
  path,
  onChange,
  onRemove,
}: {
  value: string;
  label: string;
  path: string;
  onChange: (next: string) => void;
  onRemove: () => void;
}) {
  const error = useFieldError(path);
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <TextInput
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={value}
          maxLength={MAX_OPTION}
          onChange={(event) => onChange(event.target.value)}
        />
        <RemoveButton onClick={onRemove} label={`Remove ${label.toLowerCase()}`} />
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}
