'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Eye, Loader2 } from 'lucide-react';
import { saveOfferAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import { LeaveGuard } from '@/components/dashboard/LeaveGuard';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SeasonApplicationPreview } from '@/components/vendor/SeasonApplicationFields';
import { FieldErrorsContext } from '@/components/vendor/fields';
import { offerSchema, publishProblem } from '@/lib/seasonIntake';
import { emptyOffer, type PublishedForm, type SeasonOffer } from '@/lib/seasonOffer';
import { QUESTION_TYPE_LABELS, readCategories, readQuestions } from '@/lib/seasonRules';
import type { SeasonView } from '@/lib/seasonsData';
import { cn } from '@/lib/utils';
import { formatDay } from './bits';
import { OfferFields } from './OfferFields';
import { useTabChanges, useUnsavedTabs } from './SeasonTabs';

interface Props {
  slug: string;
  marketName: string;
  timezone?: string;
  weekdays: string[];
  seasonId: string | null;
  season: SeasonView;
  editor: {
    draft: SeasonOffer | null;
    published: PublishedForm | null;
    version: number;
    paused: boolean;
    legacy: boolean;
  };
}

type Mode = 'save' | 'publish' | 'pause' | 'resume';

function CopySeasonLink({ slug, id }: { slug: string; id: string }) {
  const [result, setResult] = useState('');
  async function copy() {
    const url = new URL('/vendor/markets/apply', window.location.origin);
    url.searchParams.set('market', slug);
    url.searchParams.set('season', id);
    try {
      await navigator.clipboard.writeText(url.toString());
      setResult('Link copied');
    } catch {
      setResult(url.toString());
    }
  }
  return (
    <>
      <Button type="button" variant="outline" onClick={copy}>
        <Copy aria-hidden /> Copy application link
      </Button>
      <span role="status" className="min-w-0 break-all text-sm">
        {result}
      </span>
    </>
  );
}

function Preview({ offer, season }: { offer: SeasonOffer; season: SeasonView }) {
  const { categories, questions } = season;
  return (
    <div className="flex min-w-0 flex-col gap-5 break-words text-sm">
      <p className="rounded-lg bg-muted p-3">
        {season.applicationsOpenOn ? `Opens ${formatDay(season.applicationsOpenOn)}` : 'Opens on publication'}
        {season.applicationsCloseOn && ` · Closes ${formatDay(season.applicationsCloseOn)}`}
      </p>
      <div>
        <h3 className="font-semibold">Accepted categories</h3>
        <p>{categories.limited ? categories.allowed.map((code) => PRODUCT_LABELS[code]).join(', ') : 'All categories'}</p>
      </div>
      <SeasonApplicationPreview offer={offer} />
      {questions.length > 0 && (
        <section>
          <h3 className="mb-3 font-semibold">Additional questions</h3>
          <ol className="space-y-3">
            {questions.map((question, index) => (
              <li key={question.id}>
                <p className="font-medium">
                  {index + 1}. {question.label} {question.required && '(required)'}
                </p>
                {question.help && <p>{question.help}</p>}
                <p className="text-muted-foreground">
                  {QUESTION_TYPE_LABELS[question.type]} {question.options?.join(' · ')}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {offer.confirmation && (
        <div className="rounded-lg bg-muted p-3">
          <h3 className="font-semibold">After submission</h3>
          <p className="whitespace-pre-wrap">{offer.confirmation}</p>
        </div>
      )}
    </div>
  );
}

export function ApplicationBuilder({ slug, seasonId, season, editor, marketName, timezone, weekdays }: Props) {
  const router = useRouter();
  const { draft, version, published, paused } = editor;
  const [offer, setOffer] = useState(
    () =>
      draft ? { ...draft, timezone: timezone ?? '' } : {
        ...emptyOffer(),
        timezone: timezone ?? '',
        welcome: `Welcome to ${marketName}! Choose your selling dates and tell us about your products and the space you need.`,
        confirmation: `Thanks for applying to ${marketName}. Track your dates in Markets → Applications.`,
      },
  );
  const [baseline, setBaseline] = useState(() => JSON.stringify(offer));
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(offer) !== baseline;
  useTabChanges('application', dirty || pending);
  const others = useUnsavedTabs().filter((name) => name !== 'Application');

  const parsed = offerSchema.safeParse(offer);
  const fields: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[issue.path.join('.')] ??= issue.message;
  }
  const problem = !parsed.success
    ? (fields.timezone ?? fields.handbook ?? 'Check the amounts. Each must be between $0 and $100,000.')
    : publishProblem(parsed.data, season);
  const blocked = others.length > 0 ? `Save changes in ${others.join(', ')} before previewing.` : problem;

  // Both sides pass through the same readers because PostgreSQL JSONB can reorder object keys.
  const same =
    published &&
    parsed.success &&
    published.name === season.name &&
    published.startsOn === season.startsOn &&
    published.endsOn === season.endsOn &&
    published.applicationsOpenOn === season.applicationsOpenOn &&
    published.applicationsCloseOn === season.applicationsCloseOn &&
    JSON.stringify(readCategories(published.categories)) === JSON.stringify(season.categories) &&
    JSON.stringify(readQuestions(published.questions)) === JSON.stringify(season.questions) &&
    JSON.stringify(offerSchema.safeParse(published.offer).data) === JSON.stringify(parsed.data);
  const steps = [
    Boolean(season.startsOn && season.endsOn),
    Boolean(offer.dates.length && offer.timezone),
    Boolean(
      offer.types.every((type) => type.name.trim()) &&
      offer.plans.every((plan) => plan.name.trim()) &&
      offer.stalls.every((stall) => stall.trim()) &&
      parsed.success,
    ),
    Boolean(offer.agreement.trim() && !fields.handbook),
  ];
  const ready = steps.filter(Boolean).length;

  function run(mode: Mode) {
    if (pending || (mode === 'publish' && (blocked || same))) return;
    if (!parsed.success && (mode === 'save' || mode === 'publish')) {
      setError(problem ?? 'Please check your application settings.');
      return;
    }
    const payload = mode === 'pause' || mode === 'resume' ? published?.offer : parsed.data;
    if (!payload) return;
    setError('');
    setNotice('');
    start(async () => {
      try {
        const result = await saveOfferAction(slug, seasonId, version, mode, payload);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (mode === 'save' || mode === 'publish') {
          setOffer(payload);
          setBaseline(JSON.stringify(payload));
        }
        setOpen(false);
        setNotice(result.message ?? 'Application settings saved.');
        router.refresh();
      } catch {
        setError('Could not confirm this change. Check your connection and reload before trying again.');
      }
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3">
        {editor.legacy && (
          <p className="text-sm text-muted-foreground">
            The standard form stays live until publication. Saved dates, questions and categories update it immediately.
          </p>
        )}
        <div className="rounded-lg bg-muted/50 p-3 text-sm">
          <p className="font-medium">{same ? 'Matches published version' : blocked ? `${ready} of 4 sections filled` : 'Ready to preview'}</p>
          <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden>
            {steps.map((done, index) => (
              <div key={index} className={cn('h-1 rounded-full', done ? 'bg-green-700' : 'bg-zinc-300 dark:bg-zinc-700')} />
            ))}
          </div>
        </div>
        {published && season.id && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => run(paused ? 'resume' : 'pause')}>
              {paused ? 'Resume published version' : 'Pause applications'}
            </Button>
            <CopySeasonLink slug={slug} id={season.id} />
          </div>
        )}
      </div>

      <FieldErrorsContext.Provider value={fields}>
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
          <OfferFields
            offer={offer}
            weekdays={weekdays}
            startsOn={season.startsOn}
            endsOn={season.endsOn}
            update={(patch) => {
              setOffer((current) => ({ ...current, ...patch }));
              setError('');
              setNotice('');
            }}
          />
        </fieldset>
      </FieldErrorsContext.Provider>

      <div className="sticky bottom-0 z-10 space-y-2 border-t bg-background py-3 shadow-[0_-6px_12px_-12px_rgba(0,0,0,0.4)]">
        {error && !open && <FormAlert>{error}</FormAlert>}
        {notice && <FormAlert tone="success">{notice}</FormAlert>}
        {blocked && <p className="text-sm text-muted-foreground">{blocked}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1 basis-40"
            disabled={pending || (!dirty && Boolean(draft))}
            onClick={() => run('save')}
          >
            {pending && <Loader2 aria-hidden className="animate-spin" />} Save draft
          </Button>
          <Button
            type="button"
            className={cn(PRIMARY_BUTTON, 'flex-1 basis-40')}
            disabled={pending || Boolean(blocked)}
            onClick={() => {
              setError('');
              setOpen(true);
            }}
          >
            <Eye aria-hidden /> {same ? 'Preview' : 'Preview & publish'}
          </Button>
        </div>
      </div>

      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto p-4 sm:max-w-2xl sm:p-6">
          <DialogHeader className="min-w-0 pr-6 text-left">
            <DialogTitle className="break-words">{season.name} preview</DialogTitle>
            <DialogDescription>Preview only. No application or payment will be sent.</DialogDescription>
          </DialogHeader>
          {parsed.success && !blocked && <Preview offer={parsed.data} season={season} />}
          <p className="text-sm font-medium">
            {same
              ? 'This version is already published.'
              : paused
                ? 'This replaces the current form. Applications stay paused.'
                : 'New applicants will see this version during the application window.'}
          </p>
          {error && <FormAlert>{error}</FormAlert>}
          {blocked && <FormAlert>{blocked}</FormAlert>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Back to editing
            </Button>
            {!same && (
              <Button
                type="button"
                disabled={pending || Boolean(blocked)}
                className={cn(PRIMARY_BUTTON, 'sm:w-auto')}
                onClick={() => run('publish')}
              >
                {pending && <Loader2 aria-hidden className="animate-spin" />} Publish application
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LeaveGuard when={dirty} title="Leave without saving?" description="Your application changes will be lost if you leave this page." />
    </div>
  );
}
