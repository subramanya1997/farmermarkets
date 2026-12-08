'use client';

import { useId, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Pencil, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { sendMessageAction } from '@/app/(app)/dashboard/markets/[slug]/messages/actions';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { Field, FieldError, FieldErrorsContext, GREEN_CHECK, TextArea, TextInput } from '@/components/organizer/editor/fields';
import {
  MAX_MESSAGE_BODY,
  MAX_MESSAGE_SUBJECT,
  audienceLabel,
  audienceMembers,
  cleanMessage,
  dayName,
  productName,
  type MessageAudience,
  type MessageAudienceType,
  type MessageCandidate,
  type MessageWeekday,
} from '@/lib/messageRules';
import { cn } from '@/lib/utils';
import { CARD, MessageBody } from './bits';

const PRIMARY = 'h-12 w-full bg-green-700 px-5 text-base text-white hover:bg-green-800 sm:h-11 sm:w-auto sm:text-sm dark:bg-green-700 dark:hover:bg-green-600';
const SECONDARY = 'h-12 w-full px-5 text-base sm:h-11 sm:w-auto sm:text-sm';
const CHIP = cn(
  'h-10 rounded-full bg-white px-3.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:bg-zinc-950 dark:text-zinc-300',
  'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600',
);

function people(count: number): string {
  return `${count} ${count === 1 ? 'vendor' : 'vendors'}`;
}

export interface ComposerStart {
  starter?: string;
  subject: string;
  body: string;
  audience: MessageAudience;
}

/**
 * Pick who, write, preview, send. Opened from a starter it begins on the
 * preview with everything filled in, so sending is one more tap.
 */
export function MessageComposer({
  slug,
  marketName,
  replyTo,
  candidates,
  facets,
  start,
}: {
  slug: string;
  marketName: string;
  replyTo: string;
  candidates: MessageCandidate[];
  facets: { products: { code: string; count: number }[]; days: { day: MessageWeekday; count: number }[] };
  start: ComposerStart;
}) {
  const router = useRouter();
  const groupId = useId();
  const [mode, setMode] = useState<MessageAudienceType>(start.audience.type);
  const [product, setProduct] = useState(start.audience.type === 'product' ? start.audience.product : (facets.products[0]?.code ?? ''));
  const [day, setDay] = useState<MessageWeekday | ''>(start.audience.type === 'day' ? start.audience.day : (facets.days[0]?.day ?? ''));
  const [picked, setPicked] = useState<string[]>(start.audience.type === 'picked' ? start.audience.vendorIds : []);
  const [subject, setSubject] = useState(start.subject);
  const [body, setBody] = useState(start.body);
  const [step, setStep] = useState<'write' | 'preview'>(start.starter ? 'preview' : 'write');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const audience: MessageAudience | null = useMemo(() => {
    if (mode === 'product') return product ? { type: 'product', product } : null;
    if (mode === 'day') return day ? { type: 'day', day } : null;
    if (mode === 'picked') return picked.length ? { type: 'picked', vendorIds: picked } : null;
    return { type: mode };
  }, [mode, product, day, picked]);
  const members = useMemo(() => (audience ? audienceMembers(audience, candidates) : []), [audience, candidates]);
  const countOf = (type: 'approved' | 'pending' | 'waitlisted' | 'paperwork') => audienceMembers({ type }, candidates).length;

  const groups: { value: MessageAudienceType; label: string; count?: number; show: boolean }[] = [
    { value: 'approved', label: 'Approved vendors', count: countOf('approved'), show: true },
    { value: 'pending', label: 'Applicants waiting', count: countOf('pending'), show: countOf('pending') > 0 || mode === 'pending' },
    { value: 'waitlisted', label: 'Wait-list', count: countOf('waitlisted'), show: countOf('waitlisted') > 0 || mode === 'waitlisted' },
    { value: 'paperwork', label: 'Paperwork to finish', count: countOf('paperwork'), show: countOf('paperwork') > 0 || mode === 'paperwork' },
    { value: 'product', label: 'By what they sell', show: facets.products.length > 0 },
    { value: 'day', label: 'By market day', show: facets.days.length > 0 },
    { value: 'picked', label: 'Pick vendors', show: candidates.length > 1 || mode === 'picked' },
  ];

  function review() {
    const next: Record<string, string> = {};
    const cleaned = cleanMessage({ subject, body });
    if (!cleaned.ok) for (const issue of cleaned.errors) next[issue.path] = issue.message;
    if (!audience) next.audience = mode === 'picked' ? 'Pick at least one vendor' : 'Pick who gets this';
    else if (members.length === 0) next.audience = 'Nobody is in that group right now';
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length === 0) {
      setStep('preview');
      window.scrollTo({ top: 0 });
    }
  }

  function send() {
    if (!audience) return;
    startTransition(async () => {
      try {
        const result = await sendMessageAction(slug, { subject, body, audience, starter: start.starter });
        if (result.ok) {
          router.push(`/dashboard/markets/${slug}/messages/${result.id}?sent=1`);
          return;
        }
        setErrors(Object.fromEntries((result.fieldErrors ?? []).map((issue) => [issue.path, issue.message])));
        setFailure(result.error);
        if (result.fieldErrors?.length) setStep('write');
      } catch {
        setFailure('That did not send. Check your connection and try again.');
      }
    });
  }

  if (step === 'preview') {
    const cleaned = cleanMessage({ subject, body });
    return (
      <div className="flex flex-col gap-4">
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        <section aria-label="Preview" className={cn(CARD, 'overflow-hidden')}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-zinc-200 bg-zinc-50 px-4 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-950/40">
            <dt className="text-zinc-500 dark:text-zinc-400">To</dt>
            <dd className="font-medium break-words text-zinc-900 dark:text-zinc-50">
              {audience ? audienceLabel(audience, members.length) : ''} ({members.length})
            </dd>
            <dt className="text-zinc-500 dark:text-zinc-400">From</dt>
            <dd className="break-words text-zinc-800 dark:text-zinc-200">{marketName} via Farmer Markets</dd>
            <dt className="text-zinc-500 dark:text-zinc-400">Replies</dt>
            <dd className="break-all text-zinc-800 dark:text-zinc-200">{replyTo}</dd>
          </dl>
          <div className="px-4 py-4">
            <h2 className="text-lg leading-6 font-semibold break-words text-zinc-900 dark:text-zinc-50">{cleaned.ok ? cleaned.subject : subject}</h2>
            <MessageBody body={cleaned.ok ? cleaned.body : body} className="mt-3" />
            <p className="mt-4 border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              Every email ends with a link to stop emails from your market. Vendors also see this in their Farmer Markets dashboard.
            </p>
          </div>
        </section>
        {/* Send stays in reach under a long message; the page scrolls inside the shell, above the tab bar. */}
        <div className="sticky bottom-3 z-10 sm:static">
          <Button type="button" onClick={send} disabled={isPending || members.length === 0} className={cn(PRIMARY, 'shadow-lg sm:shadow-none')}>
            {isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
            {isPending ? 'Sending' : `Send to ${people(members.length)}`}
          </Button>
        </div>
        <Button type="button" variant="outline" onClick={() => setStep('write')} disabled={isPending} className={cn(SECONDARY, 'bg-white dark:bg-zinc-900')}>
          <Pencil aria-hidden="true" />
          Edit
        </Button>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Emails go out right away and cannot be recalled.</p>
      </div>
    );
  }

  return (
    <FieldErrorsContext.Provider value={errors}>
      <div className="flex flex-col gap-4">
        {failure ? <FormAlert>{failure}</FormAlert> : null}

        <section className={cn(CARD, 'p-4 sm:p-5')}>
          <h2 id={`${groupId}-to`} className="text-base font-semibold tracking-tight">
            Who gets it
          </h2>
          <RadioGroup
            value={mode}
            onValueChange={(next) => {
              setMode(next as MessageAudienceType);
              setErrors((current) => ({ ...current, audience: '' }));
            }}
            aria-labelledby={`${groupId}-to`}
            className="mt-2 gap-0 divide-y divide-zinc-100 dark:divide-zinc-800"
          >
            {groups
              .filter((group) => group.show)
              .map((group) => (
                <div key={group.value} className="py-1">
                  <div className="flex min-h-11 items-center gap-3">
                    <RadioGroupItem value={group.value} id={`${groupId}-${group.value}`} className="size-5" />
                    <Label htmlFor={`${groupId}-${group.value}`} className="flex flex-1 items-center justify-between gap-2 py-2 text-[15px] font-normal sm:text-sm">
                      <span>{group.label}</span>
                      {group.count !== undefined ? <span className="text-zinc-500 tabular-nums dark:text-zinc-400">{group.count}</span> : null}
                    </Label>
                  </div>
                  {group.value === 'product' && mode === 'product' ? (
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      spacing={2}
                      value={product}
                      onValueChange={(next) => (next ? setProduct(next) : undefined)}
                      aria-label="What they sell"
                      className="w-full flex-wrap pb-3 pl-8"
                    >
                      {facets.products.map((row) => (
                        <ToggleGroupItem key={row.code} value={row.code} className={CHIP}>
                          {productName(row.code)} <span className="tabular-nums opacity-70">{row.count}</span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  ) : null}
                  {group.value === 'day' && mode === 'day' ? (
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      spacing={2}
                      value={day}
                      onValueChange={(next) => (next ? setDay(next as MessageWeekday) : undefined)}
                      aria-label="Market day"
                      className="w-full flex-wrap pb-3 pl-8"
                    >
                      {facets.days.map((row) => (
                        <ToggleGroupItem key={row.day} value={row.day} className={CHIP}>
                          {dayName(row.day)} <span className="tabular-nums opacity-70">{row.count}</span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  ) : null}
                  {group.value === 'picked' && mode === 'picked' ? (
                    <ul className="max-h-72 overflow-y-auto pb-2 pl-8">
                      {candidates.map((candidate) => {
                        const id = `${groupId}-v-${candidate.vendorId}`;
                        const checked = picked.includes(candidate.vendorId);
                        return (
                          <li key={candidate.vendorId}>
                            <Label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 text-[15px] font-normal sm:text-sm">
                              <Checkbox
                                id={id}
                                checked={checked}
                                onCheckedChange={(value) =>
                                  setPicked((current) => (value === true ? [...current, candidate.vendorId] : current.filter((entry) => entry !== candidate.vendorId)))
                                }
                                className={cn('size-5', GREEN_CHECK)}
                              />
                              <span className="min-w-0 flex-1 break-words">{candidate.name}</span>
                              {candidate.status === 'pending' ? <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">Applicant</span> : null}
                              {candidate.status === 'waitlisted' ? <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">Wait-list</span> : null}
                            </Label>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              ))}
          </RadioGroup>
          <FieldError message={errors.audience || undefined} />
          <p aria-live="polite" className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {audience ? `This goes to ${people(members.length)}.` : mode === 'picked' ? 'Tick the vendors you want.' : ''}
          </p>
        </section>

        <section className={cn(CARD, 'flex flex-col gap-4 p-4 sm:p-5')}>
          <Field label="Subject" path="subject">
            {(control) => <TextInput {...control} maxLength={MAX_MESSAGE_SUBJECT} value={subject} onChange={(event) => setSubject(event.target.value)} enterKeyHint="next" />}
          </Field>
          <Field
            label="Message"
            path="body"
            hint={`Plain text. Leave a blank line between paragraphs. ${body.length.toLocaleString('en-US')} of ${MAX_MESSAGE_BODY.toLocaleString('en-US')} characters.`}
          >
            {(control) => <TextArea {...control} rows={8} maxLength={MAX_MESSAGE_BODY} value={body} onChange={(event) => setBody(event.target.value)} className="text-base sm:text-sm" />}
          </Field>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Replies go straight to <span className="break-all">{replyTo}</span>.
          </p>
        </section>

        <div className="flex">
          <Button type="button" onClick={review} className={PRIMARY}>
            Preview
          </Button>
        </div>
      </div>
    </FieldErrorsContext.Provider>
  );
}
