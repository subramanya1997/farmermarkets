'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, ChevronRight, Loader2, Send } from 'lucide-react';
import { attachApplicationDocumentAction, saveApplicationDraftAction, submitApplicationAction } from '@/app/(app)/vendor/actions';
import {
  marketDay,
  type SeasonDecisions,
  type SeasonDraft,
  type SeasonOffer,
  type SeasonRequest,
  type SeasonSubmission,
} from '@/lib/seasonOffer';
import { reusableFields, type DateConflict, type ReusableApplication } from '@/lib/applicationReuse';
import { initialRequest, starterPrefills, updateRequest, type RequestSuggestions } from './seasonRequest';
import { SeasonAgreement, SeasonApplicationFields, SeasonReceipt } from './SeasonApplicationFields';
import { cn } from '@/lib/utils';
import { WEEKDAYS, type Weekday } from '@/lib/listingEdits';
import { applicationDetailsSchema, type ChecklistItem } from '@/lib/vendorProfile';
import { SectionCard as FormSection } from './fields';
import { answerText, checkAnswers, type AnswerValue, type Answers, type SeasonQuestion } from '@/lib/seasonRules';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { WEEKDAY_LONG, WEEKDAY_SHORT } from '@/components/organizer/editor/labels';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, FieldErrorsContext, FieldGroup, SelectInput, TextArea, TextInput } from './fields';
import { PRIMARY, Callout, DocumentVerdictBadge, LINK, Pill, formatDay, plural, type ApplicationStatusCode, type LockerDocument } from './bits';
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
  offer: SeasonOffer | null;
  managed: boolean;
  revision: number;
  draft: SeasonDraft | null;
  submission: SeasonSubmission | null;
  decisions: SeasonDecisions | null;
  catalog: string[];
  suggestions: RequestSuggestions;
  reusable?: ReusableApplication[];
  conflicts?: DateConflict[];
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
  request?: SeasonRequest;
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
  'market-action flex-1 bg-white text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 sm:flex-none dark:bg-zinc-950 dark:text-zinc-300 ' +
  'focus-visible:border-green-700 focus-visible:ring-green-600/40 ' +
  'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600';

function fingerprint(values: FormValues): string {
  return JSON.stringify({
    request: values.request,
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
  offer,
  managed,
  revision,
  draft,
  submission,
  decisions,
  catalog,
  suggestions,
  reusable = [],
  conflicts = [],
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
  const [step, setStep] = useState(0);
  const [edited, setEdited] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState<{ market: string; answers: Answers } | null>(null);
  const [fromBooth, setFromBooth] = useState<Record<string, string>>({});
  const steps = ['Dates & booth', 'Questions', 'Review'];
  const today = offer ? marketDay(offer.timezone) : '';
  const [values, setValues] = useState<FormValues>(() => {
    const defaults = initialValues({ existing, carry, category, answers });
    if (!offer || submission) return defaults;
    const validAnswers = draft && draft.request.revision === revision ? draft.answers : defaults.answers;
    return {
      ...defaults,
      request: initialRequest(offer, revision, today, draft?.request, suggestions),
      answers: validAnswers,
      category: categories.some((choice) => draft?.category === choice.code) ? draft!.category : defaults.category,
      message: draft?.message ?? defaults.message,
      stallNote: '',
      days: [],
    };
  });
  // What the market has now. Documents are sent the moment they are attached, so this moves on its own.
  const [saved, setSaved] = useState<FormValues>(values);
  const [removedDraftDates] = useState(() => draft && draft.request.dates.length !== values.request?.dates.length);
  const [savingDraft, startSavingDraft] = useTransition();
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

  function answer(id: string, value: AnswerValue | undefined) {
    setEdited((previous) => new Set(previous).add(id));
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

  function goTo(next: number) {
    if (next < step)
      setValues((current) =>
        current.request
          ? {
              ...current,
              request: { ...current.request, signature: '', agreed: false },
            }
          : current,
      );
    setStep(next);
    setNotice(null);
    setSubmitted({});
    requestAnimationFrame(() => {
      rootRef.current?.focus({ preventScroll: true });
      rootRef.current?.scrollIntoView({ block: 'start' });
    });
  }

  function fail(list: { path: string; message: string }[], text: string) {
    if (values.request) {
      const stepsForIssues = list.map(({ path }) =>
        path.startsWith('request.') ? (['request.plan', 'request.signature', 'request.agreed'].includes(path) ? 2 : 0) : 1,
      );
      if (stepsForIssues.length) setStep(Math.min(...stepsForIssues));
    }
    setSubmitted(toErrorMap(list));
    setNotice({ tone: 'error', text });
    focusFirstInvalid(rootRef.current);
  }

  const fields =
    offer && values.request
      ? {
          offer,
          value: values.request,
          conflicts,
          onChange(changes: Partial<SeasonRequest>) {
            setEdited((previous) => new Set([...previous, ...Object.keys(changes).map((key) => 'request.' + key)]));
            setValues((current) => ({ ...current, request: updateRequest(offer, current.request!, changes, today) }));
            setSubmitted((errors) =>
              Object.fromEntries(Object.entries(errors).filter(([key]) => !Object.keys(changes).some((field) => key === 'request.' + field))),
            );
            setNotice(null);
          },
        }
      : null;

  const copies =
    fields && !copied && step === 0
      ? reusable.flatMap((source) => {
          const patch = reusableFields(source, fields.value, values.answers, edited, Boolean(draft));
          return patch ? [{ market: source.market, ...patch }] : [];
        })
      : [];

  function copyDetails({ market, changes, answers }: (typeof copies)[number]) {
    if (!fields || sending || savingDraft) return;
    fields.onChange(changes);
    setValues((current) => ({ ...current, answers: { ...answers, ...current.answers } }));
    setCopied({ market, answers });
  }

  function cleanRequest(request: SeasonRequest) {
    return { ...request, products: request.products.map((product) => product.trim()).filter(Boolean) };
  }

  function saveDraft() {
    if (!seasonId || !values.request || savingDraft || sending || submission) return;
    const request = { ...cleanRequest(values.request), agreed: false, signature: '' };
    setNotice(null);
    startSavingDraft(async () => {
      try {
        const result = await saveApplicationDraftAction(slug, seasonId, {
          request,
          category: values.category,
          answers: values.answers,
          message: values.message,
          stallNote: '',
        } satisfies SeasonDraft);
        if (result.ok) {
          setSaved(values);
          setNotice({
            tone: 'success',
            text: 'Private draft saved without a signature.',
            extra: (
              <Link href="/vendor/markets?tab=applications" className={LINK}>
                View drafts
              </Link>
            ),
          });
        } else if (result.fieldErrors?.length) {
          fail(result.fieldErrors, result.error);
        } else {
          setNotice({ tone: 'error', text: result.error });
        }
      } catch {
        setNotice({ tone: 'error', text: 'Could not save your draft. Check your connection and try again.' });
      }
    });
  }

  function advance() {
    if (!values.request || sending || savingDraft) return;
    if (step === 0) {
      const request = cleanRequest(values.request);
      const errors: { path: string; message: string }[] = [];
      function issue(field: string, message: string) {
        errors.push({ path: 'request.' + field, message });
      }
      if (!request.type) issue('type', 'Choose a vendor type.');
      if (!request.dates.length) issue('dates', 'Choose at least one available date.');
      if (!request.products.length) issue('products', 'Add at least one product.');
      if (request.products.length > 50 || request.products.some((product) => product.length > 120)) {
        issue('products', 'List up to 50 items of 120 characters each.');
      }
      if (new Set(request.products.map((product) => product.toLowerCase())).size !== request.products.length) {
        issue('products', 'List each product only once.');
      }
      if (!request.stall) issue('stall', 'Choose a space.');
      if (!request.lead.trim()) issue('lead', 'Who will run the booth?');
      if (!/^[+()\d .-]+$/.test(request.phone) || !/^\d{7,15}$/.test(request.phone.replace(/\D/g, ''))) {
        issue('phone', 'Enter a phone number with 7 to 15 digits.');
      }
      if (errors.length) return fail(errors, 'Check your dates and booth details.');
      // Regenerate earlier suggestions on a date/space edit. Explicit vendor
      // answers and draft edits always take precedence, even when cleared.
      const next = starterPrefills(questions, request);
      const oldDraft = draft && revision === draft.request.revision ? draft : null;
      const original = oldDraft ? starterPrefills(questions, oldDraft.request) : {};
      const updated = { ...values.answers };
      for (const key of ['starter-products', 'starter-space']) {
        if (edited.has(key) || (oldDraft?.answers[key] != null && oldDraft.answers[key] !== original[key])) {
          delete next[key];
          continue;
        }
        if (next[key]) updated[key] = next[key];
        else if (fromBooth[key] || original[key]) delete updated[key];
      }
      setFromBooth(next);
      setValues({ ...values, answers: updated });
    } else {
      const issues = checkAnswers(questions, values.answers).issues;
      if (categories.length && !values.category) issues.push({ path: 'category', message: 'Choose your main product category.' });
      if (issues.length) return fail(issues, 'Check the highlighted questions.');
    }
    goTo(step + 1);
  }

  function submit() {
    if (sending || savingDraft || submission) return;
    const details = applicationDetailsSchema.safeParse({ days: values.days, stall_note: values.stallNote, message: values.message });
    const checked = checkAnswers(questions, values.answers);
    const issues = [
      ...(details.success ? [] : details.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))),
      ...checked.issues,
    ];
    if (values.request) {
      if (!values.request.plan) issues.push({ path: 'request.plan', message: 'Choose a payment plan.' });
      if (!values.request.agreed) issues.push({ path: 'request.agreed', message: 'Read and accept the agreement.' });
      if (!values.request.signature.trim()) issues.push({ path: 'request.signature', message: 'Type your full name to sign.' });
    }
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
          request: sent.request ? cleanRequest(sent.request) : undefined,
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
  const canSend = !submission && (status === null || reopening || dirty);
  const idle = reopening
    ? 'Sending reopens your application.'
    : listed
      ? 'Changes update your market details.'
      : 'The market will see your sign-in email.';
  const questionHint = (question: SeasonQuestion) =>
    [
      question.help,
      Object.hasOwn(fromBooth, question.id)
        ? values.answers[question.id] === fromBooth[question.id]
          ? 'From your booth details.'
          : null
        : copied && Object.hasOwn(copied.answers, question.id) && !edited.has(question.id)
          ? `From ${copied.market}.`
          : suggested.includes(question.id) && !existing && !edited.has(question.id)
            ? 'From an earlier application.'
            : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  // Group by the saved snapshot so typing never moves the focused field.
  const remaining = questions.filter(
    (q) => q.required && saved.answers[q.id] == null && !Object.hasOwn(fromBooth, q.id) && !Object.hasOwn(copied?.answers ?? {}, q.id),
  );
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
      <div ref={rootRef} tabIndex={-1} className="flex scroll-mt-24 flex-col gap-4 outline-none">
        <LeaveGuard when={dirty && !sending} />
        {submission ? (
          <SeasonReceipt managed={managed} submission={submission} decisions={decisions} />
        ) : (
          <div className="flex flex-col gap-4" inert={sending || savingDraft}>
            {fields && (
              <nav aria-label="Application progress">
                <ol className="grid grid-cols-3 gap-2">
                  {steps.map((name, index) => (
                    <li
                      key={name}
                      aria-current={index === step ? 'step' : undefined}
                      className={cn(
                        'border-b-2 pb-2 text-xs sm:text-sm',
                        index === step
                          ? 'border-green-700 font-semibold text-green-800 dark:text-green-300'
                          : 'border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400',
                      )}
                    >
                      {index < step ? (
                        <button type="button" className="text-left underline underline-offset-4" onClick={() => goTo(index)}>
                          {index + 1}. {name}
                        </button>
                      ) : (
                        <span>
                          {index + 1}. {name}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            {fields && step === 0 && (
              <>
                {draft && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Private draft
                    {draft.request.revision !== revision && ' · The form changed. Review your answers.'}
                    {removedDraftDates && ' · Some dates are no longer available.'}
                  </p>
                )}
                {copies.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-medium text-green-800 dark:text-green-300">
                      Reuse details from another market
                    </summary>
                    <p className="my-2 text-zinc-600 dark:text-zinc-400">
                      Only the blank fields shown here will be filled. You can edit them before sending.
                    </p>
                    {copies.map((copy, index) => (
                      <div key={index} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
                        <div className="min-w-0 flex-auto space-y-1 break-words">
                          <p className="font-medium">{copy.market}</p>
                          {copy.changes.products && <p>{copy.changes.products.join(', ')}</p>}
                          {copy.changes.type && <p>Vendor type · {copy.changes.type}</p>}
                          {copy.changes.stall && <p>Space · {copy.changes.stall}</p>}
                          {questions
                            .filter((q) => Object.hasOwn(copy.answers, q.id))
                            .map((q) => (
                              <p key={q.id}>
                                {q.label} {answerText(copy.answers[q.id])}
                              </p>
                            ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={sending || savingDraft}
                          aria-label={`Use details from ${copy.market}`}
                          onClick={() => copyDetails(copy)}
                        >
                          Use details
                        </Button>
                      </div>
                    ))}
                  </details>
                )}
                {copied && (
                  <p role="status" className="text-sm text-green-800 dark:text-green-300">
                    Filled from {copied.market}.
                  </p>
                )}
                <SeasonApplicationFields {...fields} today={today} catalog={catalog} />
              </>
            )}
            {(!fields || step === 1) && (
              <>
                {!fields && !existing && carry?.seasonName && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">Details from {carry.seasonName}</p>
                )}
                {questions.length > 0 && (
                  <div id="questions" className="scroll-mt-16 space-y-3">
                    {remaining.length > 0 && <div className="space-y-4">{remaining.map(renderQuestion)}</div>}
                    {other.length > 0 && (
                      <details className="border-t" key={other.map((q) => q.id).join(',')}>
                        <summary className="cursor-pointer py-3 text-sm font-medium text-green-800 dark:text-green-300">
                          {other.some(
                            (q) => saved.answers[q.id] != null || Object.hasOwn(fromBooth, q.id) || Object.hasOwn(copied?.answers ?? {}, q.id),
                          )
                            ? 'Prefilled and optional answers'
                            : 'Optional questions'}{' '}
                          ({other.length})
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
                      hint={pickedCategory?.full ? 'This category is full. You may be waitlisted.' : undefined}
                    >
                      {(control) => (
                        <SelectInput
                          {...control}
                          value={values.category || undefined}
                          options={categories.map((choice) => ({
                            value: choice.code,
                            label: choice.full ? `${choice.label} (full)` : choice.label,
                          }))}
                          placeholder="Choose a category"
                          onChange={(value) => set('category', value ?? '')}
                        />
                      )}
                    </Field>
                  ) : null}
                  {!fields && (
                    <FieldGroup
                      legend="Market days"
                      hint={listed ? 'Shown on your public market listing.' : 'Optional if your days vary.'}
                      path="days"
                    >
                      <ChipGroup
                        options={WEEKDAYS}
                        labels={WEEKDAY_LONG}
                        short={WEEKDAY_SHORT}
                        value={values.days}
                        onChange={(next) => set('days', next)}
                      />
                    </FieldGroup>
                  )}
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
                    <Field label="Note to the market" optional path="message">
                      {(control) => (
                        <TextArea
                          {...control}
                          value={values.message}
                          maxLength={MAX_MESSAGE}
                          rows={3}
                          className="min-h-20"
                          onChange={(event) => set('message', event.target.value)}
                        />
                      )}
                    </Field>
                  )}
                  {!showDocuments && items.length > 0 ? (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium">
                        {owed ? `${plural(owed, 'document', 'documents')} required after applying` : 'Optional documents after applying'}
                      </summary>
                      <ul className="mt-2 list-inside list-disc">
                        {items.map((item) => (
                          <li key={item.id}>
                            {item.label}
                            {!item.required && ' (optional)'}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </FormSection>
              </>
            )}
            {fields && step === 2 && (
              <>
                <div className="space-y-1 rounded-xl border p-4 text-sm break-words">
                  <p className="font-semibold">
                    {fields.value.type} · {fields.value.quantity} × {fields.value.stall}
                  </p>
                  <p>{cleanRequest(fields.value).products.join(', ')}</p>
                  <p>
                    Booth lead · {fields.value.lead} · {fields.value.phone}
                  </p>
                  {fields.value.preference && <p>{fields.value.preference}</p>}
                  <details>
                    <summary className="cursor-pointer pt-2 font-medium">Check your answers</summary>
                    <div className="mt-2 space-y-2">
                      {pickedCategory && <p>Main product · {pickedCategory.label}</p>}
                      {questions.map((question) => {
                        const answer = values.answers[question.id];
                        return (
                          <p key={question.id}>
                            <strong>{question.label}</strong>
                            <br />
                            {answerText(answer) || '—'}
                          </p>
                        );
                      })}
                      {values.message && <p>{values.message}</p>}
                    </div>
                  </details>
                </div>
                <SeasonAgreement {...fields} />
                <p className="text-xs text-zinc-600 dark:text-zinc-400">{idle}</p>
              </>
            )}
          </div>
        )}

        {showDocuments ? (
          // The overview and notification links lead here when a market is waiting on a document.
          <div id="documents" className="scroll-mt-16">
            <FormSection
              title="Documents"
              description={
                documentsEnabled
                  ? 'Selecting or uploading sends the file immediately. Only this market and our team can open it.'
                  : 'Requested by the market.'
              }
            >
              {!documentsEnabled ? (
                <Callout title="Document uploads are not available yet">We’ll let you know when you can upload.</Callout>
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

        {!submission && !canSend && !listed && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">The market can see your sign-in email.</p>
        )}
        <StickyBar
          notice={fields ? null : notice}
          idle={
            fields ? (
              <span className="flex flex-wrap items-center gap-1">
                {notice && (
                  <span
                    className={cn(
                      'basis-full',
                      notice.tone === 'error' ? 'text-red-700 dark:text-red-400' : 'text-green-800 dark:text-green-300',
                    )}
                  >
                    {notice.text} {notice.extra}
                  </span>
                )}
                {step > 0 && (
                  <Button type="button" variant="ghost" disabled={sending || savingDraft} onClick={() => goTo(step - 1)}>
                    Back
                  </Button>
                )}
                <Button type="button" variant="ghost" disabled={sending || savingDraft} onClick={saveDraft}>
                  Save private draft
                </Button>
              </span>
            ) : (
              idle
            )
          }
          label={fields && step < 2 ? (step === 0 ? 'Continue to market questions' : 'Continue to review and sign') : cta}
          icon={fields && step < 2 ? <ChevronRight aria-hidden /> : undefined}
          busyLabel={savingDraft ? 'Saving draft…' : listed ? 'Saving' : 'Sending'}
          busy={sending || savingDraft}
          disabled={!canSend || savingDraft}
          onSubmit={fields && step < 2 ? advance : submit}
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
              <Button type="button" disabled={sending} onClick={() => void send(chosen, chosenDocument?.label ?? 'it')} className={PRIMARY}>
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
                className="w-full sm:w-auto"
              >
                Keep the one I sent
              </Button>
            </div>
          ) : null}
          {replacing ? <p className="text-xs text-zinc-500 dark:text-zinc-400">The market checks the new one again.</p> : null}
          {chosenDocument?.expired ? (
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
              That document has expired. The market may ask for a current one.
            </p>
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
                    className="w-full sm:w-auto"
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
