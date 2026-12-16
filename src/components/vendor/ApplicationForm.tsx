'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, FileText, Loader2, Send, Sparkles } from 'lucide-react';
import { attachApplicationDocumentAction, submitApplicationAction } from '@/app/(app)/vendor/actions';
import { WEEKDAYS, type Weekday } from '@/lib/listingEdits';
import { applicationDetailsSchema, type ChecklistItem } from '@/lib/vendorProfile';
import { SectionCard as FormSection } from './fields';
import { checkAnswers, type AnswerValue, type Answers, type SeasonQuestion } from '@/lib/seasonRules';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { WEEKDAY_LONG, WEEKDAY_SHORT } from '@/components/organizer/editor/labels';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, FieldErrorsContext, FieldGroup, SelectInput, TextArea, TextInput } from './fields';
import { Callout, DocumentVerdictBadge, LINK, Pill, formatDay, type ApplicationStatusCode, type LockerDocument } from './bits';
import { DocumentUpload } from './DocumentUpload';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { StickyBar, focusFirstInvalid, toErrorMap, type Notice } from './StickyBar';

export interface SentDocument {
  itemId: string;
  documentId: string;
  documentLabel: string;
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
}

export interface ExistingApplication {
  status: ApplicationStatusCode;
  days: string[];
  stallNote: string | null;
  message: string | null;
  sent: SentDocument[];
}

export interface CategoryChoice {
  code: string;
  label: string;
  /** The market has approved as many vendors in this category as it takes. */
  full: boolean;
}

export interface ApplicationFormProps {
  slug: string;
  /** The season applied for; null while the market has not saved one (the server picks it). */
  seasonId: string | null;
  /** The market's questions for this season. */
  questions: SeasonQuestion[];
  /** Answers on file, or ones the vendor gave other markets, by question id. */
  answers: Answers;
  /** Question ids whose answer came from an earlier application and was not sent here yet. */
  suggested: string[];
  categories: CategoryChoice[];
  /** The category on file, carried over, or the first thing the vendor sells that the market takes. */
  category: string | null;
  /** Days and stall note carried from the vendor's application for another season here. */
  carry: { days: string[]; stallNote: string | null; seasonName: string | null } | null;
  items: ChecklistItem[];
  existing: ExistingApplication | null;
  documents: LockerDocument[];
  documentsEnabled: boolean;
  limits: { maxDocumentBytes: number; documentTypes: string[] };
}

const MAX_STALL = 140;
const MAX_MESSAGE = 600;

interface FormValues {
  days: Weekday[];
  stallNote: string;
  message: string;
  chosen: Record<string, string>;
  category: string;
  answers: Answers;
}

type Start = Pick<ApplicationFormProps, 'existing' | 'carry' | 'category' | 'answers'>;

function initialValues({ existing, carry, category, answers }: Start): FormValues {
  const days = existing?.days ?? carry?.days ?? [];
  return {
    days: WEEKDAYS.filter((day) => days.includes(day)),
    stallNote: existing?.stallNote ?? carry?.stallNote ?? '',
    message: existing?.message ?? '',
    chosen: Object.fromEntries((existing?.sent ?? []).map((line) => [line.itemId, line.documentId])),
    category: category ?? '',
    answers,
  };
}

const YES_NO =
  'h-11 flex-1 rounded-full bg-white px-5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 sm:flex-none dark:bg-zinc-950 dark:text-zinc-300 ' +
  'focus-visible:border-green-700 focus-visible:ring-green-600/40 ' +
  'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600';

function fingerprint(values: FormValues): string {
  return JSON.stringify({
    days: values.days,
    stallNote: values.stallNote.trim(),
    message: values.message.trim(),
    chosen: Object.entries(values.chosen).sort(([a], [b]) => a.localeCompare(b)),
    category: values.category,
    answers: Object.entries(values.answers)
      .filter(([, value]) => value !== '' && !(Array.isArray(value) && value.length === 0))
      .map(([id, value]) => [id, typeof value === 'string' ? value.trim() : value])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  });
}

export function ApplicationForm({
  slug,
  seasonId,
  questions,
  answers,
  suggested,
  categories,
  category,
  carry,
  items,
  existing,
  documents,
  documentsEnabled,
  limits,
}: ApplicationFormProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<FormValues>(() => initialValues({ existing, carry, category, answers }));
  // What the market has now. Documents are sent the moment they are attached, so this moves on its own.
  const [saved, setSaved] = useState<FormValues>(() => initialValues({ existing, carry, category, answers }));
  const [uploaded, setUploaded] = useState<LockerDocument[]>([]);
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [sending, startSending] = useTransition();

  const status = existing?.status ?? null;
  const listed = status === 'approved';
  const reopening = status === 'denied' || status === 'withdrawn';
  const dirty = fingerprint(values) !== fingerprint(saved);

  // The locker as the server knows it, plus anything uploaded here since.
  const locker = useMemo(() => {
    const known = new Set(documents.map((document) => document.id));
    return [...documents, ...uploaded.filter((document) => !known.has(document.id))];
  }, [documents, uploaded]);

  const sentByItem = useMemo(() => new Map((existing?.sent ?? []).map((line) => [line.itemId, line])), [existing]);
  // Documents come after applying: a new application only says what the market will ask for.
  const showDocuments = items.length > 0 && (status === 'pending' || status === 'approved' || status === 'waitlisted');
  const pickedCategory = categories.find((choice) => choice.code === values.category);
  // Anything brought in from elsewhere still has to be sent, so a first send is never "no changes".
  const prefilled = !existing && (Boolean(carry) || suggested.length > 0);

  function answer(id: string, value: AnswerValue | undefined) {
    setValues((current) => {
      const next = { ...current.answers };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return { ...current, answers: next };
    });
    setNotice(null);
  }
  const owed = items.filter((item) => item.required).length;

  // Errors from the last send fade out as they are fixed.
  const errors = useMemo(() => {
    const paths = Object.keys(submitted);
    if (paths.length === 0) return submitted;
    const tooLong: Record<string, boolean> = {
      stall_note: values.stallNote.trim().length > MAX_STALL,
      message: values.message.trim().length > MAX_MESSAGE,
    };
    const open = new Set(checkAnswers(questions, values.answers).issues.map((issue) => issue.path));
    const stillWrong = (path: string) => {
      if (path in tooLong) return tooLong[path];
      if (path === 'category') return !values.category;
      if (path.startsWith('answers.')) return open.has(path);
      return true;
    };
    return Object.fromEntries(paths.filter(stillWrong).map((path) => [path, submitted[path]]));
  }, [submitted, values, questions]);

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  function choose(itemId: string, documentId: string | undefined) {
    setValues((current) => {
      const chosen = { ...current.chosen };
      if (documentId) chosen[itemId] = documentId;
      else delete chosen[itemId];
      return { ...current, chosen };
    });
    setNotice(null);
  }

  function fail(list: { path: string; message: string }[], text: string) {
    setSubmitted(toErrorMap(list));
    setNotice({ tone: 'error', text });
    focusFirstInvalid(rootRef.current);
  }

  function submit() {
    if (sending) return;
    const details = applicationDetailsSchema.safeParse({ days: values.days, stall_note: values.stallNote, message: values.message });
    const checked = checkAnswers(questions, values.answers);
    const issues = [
      ...(details.success ? [] : details.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))),
      ...checked.issues,
    ];
    if (issues.length) {
      fail(issues, 'A few fields need a fix.');
      return;
    }
    setSubmitted({});
    setNotice(null);
    const sent = { ...values, stallNote: values.stallNote.trim(), message: values.message.trim() };
    startSending(async () => {
      try {
        const result = await submitApplicationAction(slug, {
          days: sent.days,
          stall_note: sent.stallNote,
          message: sent.message,
          documents: sent.chosen,
          season_id: seasonId,
          category: sent.category || null,
          answers: checked.answers,
        });
        if (result.ok) {
          setValues(sent);
          setSaved(sent);
          setNotice({
            tone: 'success',
            text: result.message ?? 'Sent.',
            extra: (
              <Link href="/vendor/markets" className={LINK}>
                All markets
              </Link>
            ),
          });
          router.refresh();
        } else if (result.fieldErrors?.length) {
          fail(result.fieldErrors, result.error);
        } else {
          setNotice({ tone: 'error', text: result.error });
        }
      } catch {
        setNotice({ tone: 'error', text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  /**
   * Attach one document and send it to the market right away. Nothing else on
   * the application changes. Returns an error, or null.
   */
  async function sendDocument(itemId: string, documentId: string): Promise<string | null> {
    try {
      const result = await attachApplicationDocumentAction(slug, itemId, documentId, seasonId);
      if (!result.ok) return result.error;
      setSaved((current) => ({ ...current, chosen: { ...current.chosen, [itemId]: documentId } }));
      setValues((current) => ({ ...current, chosen: { ...current.chosen, [itemId]: documentId } }));
      router.refresh();
      return null;
    } catch {
      return 'That did not go through. Check your connection and try again.';
    }
  }

  const cta = listed
    ? 'Save changes'
    : reopening
      ? 'Send again'
      : status === 'pending' || status === 'waitlisted'
        ? 'Update application'
        : 'Send application';
  const canSend = status === null || reopening || dirty;
  const idle = reopening
    ? 'Sending reopens your application.'
    : listed
      ? 'Changes appear on the market page.'
      : 'The market will see your sign-in email.';
  const questionHint = (question: SeasonQuestion) =>
    [question.help, suggested.includes(question.id) && !existing ? 'From an earlier application.' : null].filter(Boolean).join(' ') || undefined;

  // Group by the saved snapshot so typing never moves the focused field.
  const remaining = questions.filter((q) => q.required && saved.answers[q.id] == null);
  const other = questions.filter((q) => !remaining.includes(q));
  const renderQuestion = (question: SeasonQuestion) => {
    const value = values.answers[question.id];
    const path = `answers.${question.id}`;
    if (question.type === 'yesno') {
      return (
        <FieldGroup key={question.id} legend={<QuestionLabel question={question} />} hint={questionHint(question)} path={path}>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={2}
            value={value === true ? 'yes' : value === false ? 'no' : ''}
            onValueChange={(next) => answer(question.id, next === 'yes' ? true : next === 'no' ? false : undefined)}
            className="flex w-full flex-wrap justify-start"
          >
            <ToggleGroupItem value="yes" className={YES_NO}>
              Yes
            </ToggleGroupItem>
            <ToggleGroupItem value="no" className={YES_NO}>
              No
            </ToggleGroupItem>
          </ToggleGroup>
        </FieldGroup>
      );
    }
    if (question.type === 'multi') {
      const options = question.options ?? [];
      return (
        <FieldGroup key={question.id} legend={<QuestionLabel question={question} />} hint={questionHint(question)} path={path}>
          <ChipGroup
            options={options}
            labels={Object.fromEntries(options.map((option) => [option, option]))}
            value={Array.isArray(value) ? value : []}
            onChange={(next) => answer(question.id, next.length ? next : undefined)}
          />
        </FieldGroup>
      );
    }
    return (
      <Field key={question.id} label={question.label} optional={!question.required} path={path} hint={questionHint(question)}>
        {(control) =>
          question.type === 'single' ? (
            <SelectInput
              {...control}
              value={typeof value === 'string' ? value : undefined}
              options={(question.options ?? []).map((option) => ({ value: option, label: option }))}
              placeholder="Choose one"
              emptyLabel={question.required ? undefined : 'No answer'}
              onChange={(next) => answer(question.id, next)}
            />
          ) : question.type === 'long' ? (
            <TextArea
              {...control}
              value={typeof value === 'string' ? value : ''}
              maxLength={1500}
              rows={3}
              className="min-h-24"
              onChange={(event) => answer(question.id, event.target.value)}
            />
          ) : (
            <TextInput
              {...control}
              value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
              maxLength={question.type === 'number' ? 12 : 200}
              inputMode={question.type === 'number' ? 'decimal' : undefined}
              onChange={(event) => answer(question.id, event.target.value)}
            />
          )
        }
      </Field>
    );
  };

  return (
    <FieldErrorsContext.Provider value={errors}>
      <div ref={rootRef} className="flex flex-col gap-4">
        <LeaveGuard when={dirty} />
        {prefilled ? (
          <p className="flex items-start gap-2 text-sm text-green-950 dark:text-green-100">
            <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
            <span>
              {carry?.seasonName ? `Check details from your ${carry.seasonName} application.` : 'Check the answers from your previous applications.'}
            </span>
          </p>
        ) : null}
        {questions.length > 0 && (
          <div id="questions" className="scroll-mt-16 space-y-3">
            {remaining.length > 0 && (
              <FormSection title={remaining.length === 1 ? '1 required question' : `${remaining.length} required questions`}>
                {remaining.map(renderQuestion)}
              </FormSection>
            )}
            {other.length > 0 && (
              <details className="border-t" key={other.map((q) => q.id).join(',')} open={(!existing && prefilled) || undefined}>
                <summary className="cursor-pointer py-3 text-sm font-medium text-green-800 dark:text-green-300">
                  {other.some((q) => saved.answers[q.id] != null) ? 'Review answers and optional questions' : 'Optional questions'} ({other.length})
                </summary>
                <div className="space-y-5 pb-3">{other.map(renderQuestion)}</div>
              </details>
            )}
          </div>
        )}
        <FormSection id="category" title={listed ? 'Your listing' : 'Market details'}>
          {!listed && categories.length > 0 ? (
            <Field
              label="Main product"
              path="category"
              hint={
                pickedCategory?.full
                  ? 'That category is full right now. You can still apply, and the market may put you on its wait-list.'
                  : undefined
              }
            >
              {(control) => (
                <SelectInput
                  {...control}
                  value={values.category || undefined}
                  options={categories.map((choice) => ({ value: choice.code, label: choice.full ? `${choice.label} (full)` : choice.label }))}
                  placeholder="Choose a category"
                  onChange={(value) => set('category', value ?? '')}
                />
              )}
            </Field>
          ) : null}
          <FieldGroup
            legend="Market days"
            hint={listed ? 'Shown on the market page as soon as you save.' : 'Optional if your days vary.'}
            path="days"
          >
            <ChipGroup options={WEEKDAYS} labels={WEEKDAY_LONG} short={WEEKDAY_SHORT} value={values.days} onChange={(next) => set('days', next)} />
          </FieldGroup>
          {listed ? (
            <Field label="Where to find your stall" optional path="stall_note" hint="Shown on the market page.">
              {(control) => (
                <TextInput
                  {...control}
                  value={values.stallNote}
                  maxLength={MAX_STALL}
                  placeholder="Row B, near the fountain"
                  onChange={(event) => set('stallNote', event.target.value)}
                />
              )}
            </Field>
          ) : (
            <Field label="Note to the market" optional path="message" hint="Only the market sees this.">
              {(control) => (
                <TextArea
                  {...control}
                  value={values.message}
                  maxLength={MAX_MESSAGE}
                  rows={3}
                  className="min-h-20"
                  placeholder="We have sold nearby for three years and bring our own tent."
                  onChange={(event) => set('message', event.target.value)}
                />
              )}
            </Field>
          )}
          {!showDocuments && items.length > 0 ? (
            <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
              {owed > 0
                ? `This market asks for ${owed === 1 ? 'a document' : `${owed} documents`}, like a permit or insurance. You can add ${owed === 1 ? 'it' : 'them'} right after you apply.`
                : 'This market lists a few optional documents. You can add them after you apply.'}
            </p>
          ) : null}
        </FormSection>

        {showDocuments ? (
          // The overview and the top bar link straight here when a market is waiting on a document.
          <div id="documents" className="scroll-mt-16">
            <FormSection
              title="Documents"
              description={
                documentsEnabled
                  ? 'Each one goes to the market as soon as you pick or upload it. Only this market and our team can open it.'
                  : 'What this market asks vendors for.'
              }
            >
              {!documentsEnabled ? (
                <Callout title="Document uploads are not available yet">
                  Your application is in. We will let you know when you can add documents here.
                </Callout>
              ) : null}
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {items.map((item) => (
                  <ChecklistRow
                    key={item.id}
                    item={item}
                    sent={sentByItem.get(item.id) ?? null}
                    chosen={values.chosen[item.id]}
                    locker={locker}
                    documentsEnabled={documentsEnabled}
                    limits={limits}
                    onChoose={(documentId) => choose(item.id, documentId)}
                    onSend={(documentId) => sendDocument(item.id, documentId)}
                    onUploaded={(document) => setUploaded((current) => [...current, document])}
                  />
                ))}
              </ul>
            </FormSection>
          </div>
        ) : null}

        {!canSend && !listed && <p className="text-sm text-zinc-600 dark:text-zinc-400">The market can see your sign-in email.</p>}
        <StickyBar
          notice={notice}
          idle={idle}
          label={cta}
          busyLabel={listed ? 'Saving' : 'Sending'}
          busy={sending}
          disabled={!canSend}
          onSubmit={submit}
        />
      </div>
    </FieldErrorsContext.Provider>
  );
}

/** A question as a group legend, with "optional" in the same quiet style `Field` uses. */
function QuestionLabel({ question }: { question: SeasonQuestion }) {
  return (
    <>
      {question.label}
      {question.required ? null : <span className="ml-1 font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>}
    </>
  );
}

type RowPhase = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; label: string } | { kind: 'error'; text: string };

function ChecklistRow({
  item,
  sent,
  chosen,
  locker,
  documentsEnabled,
  limits,
  onChoose,
  onSend,
  onUploaded,
}: {
  item: ChecklistItem;
  sent: SentDocument | null;
  chosen: string | undefined;
  locker: LockerDocument[];
  documentsEnabled: boolean;
  limits: { maxDocumentBytes: number; documentTypes: string[] };
  onChoose: (documentId: string | undefined) => void;
  onSend: (documentId: string) => Promise<string | null>;
  onUploaded: (document: LockerDocument) => void;
}) {
  const [phase, setPhase] = useState<RowPhase>({ kind: 'idle' });
  const sending = phase.kind === 'sending';
  const options = locker.map((document) => ({
    value: document.id,
    label: document.expired
      ? `${document.label} (expired)`
      : document.expiresOn
        ? `${document.label}, until ${formatDay(document.expiresOn)}`
        : document.label,
  }));
  // Picked in the list but not sent: only when it would replace one the market already has.
  const replacing = Boolean(sent && chosen && chosen !== sent.documentId);
  const chosenDocument = locker.find((document) => document.id === chosen);
  const turnedDown = sent?.status === 'rejected' && !replacing;

  async function send(documentId: string, label: string) {
    setPhase({ kind: 'sending' });
    const error = await onSend(documentId);
    setPhase(error ? { kind: 'error', text: error } : { kind: 'sent', label });
  }

  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-medium break-words text-zinc-900 dark:text-zinc-50">{item.label}</h3>
        {item.required ? <Pill tone="amber">Required</Pill> : <Pill tone="zinc">Optional</Pill>}
      </div>
      {item.description ? <p className="mt-1 text-sm break-words text-zinc-600 dark:text-zinc-400">{item.description}</p> : null}

      {sent ? (
        <div className="mt-3 space-y-1.5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-zinc-700 dark:text-zinc-300">
              Sent: <span className="font-medium">{sent.documentLabel}</span>
            </span>
            <DocumentVerdictBadge status={sent.status} />
          </div>
          {sent.status === 'rejected' && sent.note ? (
            <p className="break-words whitespace-pre-line text-red-900 dark:text-red-200">{sent.note}</p>
          ) : null}
          {turnedDown ? <p className="font-medium text-red-800 dark:text-red-300">Pick or upload a new one below.</p> : null}
        </div>
      ) : null}

      {documentsEnabled ? (
        <div className="mt-3 flex flex-col gap-3">
          {locker.length > 0 ? (
            <Field
              label={sent ? 'Send a different document' : 'Choose from your documents'}
              optional={!item.required || Boolean(sent)}
              path={`documents.${item.id}`}
            >
              {(control) => (
                <SelectInput
                  {...control}
                  value={chosen}
                  options={options}
                  placeholder="Choose a document"
                  disabled={sending}
                  onChange={(value) => {
                    onChoose(value);
                    if (!value) return;
                    // A first document goes straight to the market. Swapping one it already has asks first, below.
                    if (!sent) void send(value, locker.find((document) => document.id === value)?.label ?? 'it');
                    else setPhase({ kind: 'idle' });
                  }}
                />
              )}
            </Field>
          ) : null}

          {replacing && chosen ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                disabled={sending}
                onClick={() => void send(chosen, chosenDocument?.label ?? 'it')}
                className="h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:h-9 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600"
              >
                {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
                {sending ? 'Sending' : 'Send this one instead'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={sending}
                onClick={() => {
                  onChoose(sent?.documentId);
                  setPhase({ kind: 'idle' });
                }}
                className="h-11 w-full sm:h-9 sm:w-auto"
              >
                Keep the one I sent
              </Button>
            </div>
          ) : null}
          {replacing ? <p className="text-xs text-zinc-500 dark:text-zinc-400">The market checks the new one again.</p> : null}
          {chosenDocument?.expired ? (
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">That document has expired. The market may ask for a current one.</p>
          ) : null}

          <DocumentUpload
            compact
            defaultLabel={item.label}
            maxBytes={limits.maxDocumentBytes}
            contentTypes={limits.documentTypes}
            buttonLabel={locker.length > 0 ? 'Upload a new file' : 'Upload a file'}
            disabled={sending}
            onUploaded={(document) => {
              onUploaded(document);
              onChoose(document.id);
              // A first document goes straight to the market. Replacing one it already has asks first, above.
              if (!sent) void send(document.id, document.label);
              else setPhase({ kind: 'idle' });
            }}
          />

          <div aria-live="polite" className="text-sm">
            {phase.kind === 'sending' && !replacing ? (
              <p className="flex items-start gap-2 text-zinc-600 dark:text-zinc-400">
                <Loader2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin" />
                Sending to the market
              </p>
            ) : null}
            {phase.kind === 'sent' ? (
              <p className="flex items-start gap-2 font-medium text-green-800 dark:text-green-300">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 break-words">Sent {phase.label} to the market.</span>
              </p>
            ) : null}
            {phase.kind === 'error' ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <p role="alert" className="flex min-w-0 items-start gap-2 font-medium text-red-700 dark:text-red-400">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 break-words">{phase.text}</span>
                </p>
                {chosen && !replacing && chosen !== sent?.documentId ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void send(chosen, chosenDocument?.label ?? 'it')}
                    className="h-11 w-full shrink-0 sm:h-9 sm:w-auto"
                  >
                    Try again
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}
