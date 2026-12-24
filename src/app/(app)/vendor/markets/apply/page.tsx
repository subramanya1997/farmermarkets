import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { cachedVendorOverview, needsAction } from '../../_lib/overview';
import { applicationFormFor } from '@/lib/vendors';
import { DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_BYTES } from '@/lib/vendorProfile';
import { ApplicationForm, type ExistingApplication } from '@/components/vendor/ApplicationForm';
import { ApplicationBadge, Callout, LINK, NoteFrom, formatDay, place, type LockerDocument } from '@/components/vendor/bits';
import { ReapplyButton } from '@/components/vendor/ReapplyButton';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { starterAnswers } from '@/lib/applicationReuse';
import { defaultCategory, type Answers } from '@/lib/seasonRules';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Apply to a market',
  robots: { index: false, follow: false },
};

export default async function ApplyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { market: raw, season: rawSeason } = await searchParams;
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const seasonParam = typeof rawSeason === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(rawSeason) ? rawSeason : null;
  if (rawSeason !== undefined && !seasonParam) notFound();
  if (!slug) redirect('/vendor/markets');
  const query = `market=${encodeURIComponent(slug)}${seasonParam ? `&season=${seasonParam}` : ''}`;
  const [user, market] = await Promise.all([requireOrganizer(`/vendor/markets/apply?${query}`), getPublishedMarket(slug)]);
  if (!market) notFound();
  const form = await applicationFormFor(user, market, seasonParam);
  // Preserve the intended season across profile setup. A season link always
  // takes the applicant back to the full form before anything is sent.
  if (!form.closed && (form.profileState === 'none' || form.profileState === 'draft') && !form.application) {
    const target = seasonParam ?? (form.offer ? form.season.id : null);
    redirect(`/vendor?market=${encodeURIComponent(market.slug)}${target ? `&season=${target}` : ''}`);
  }

  const application = form.application;
  const listed = application?.status === 'approved';
  const where = place(form.market);
  const intro = form.checklist.settings.intro;
  const { season, otherSeason } = form;
  const open = application ? ['pending', 'approved', 'waitlisted'].includes(application.status) : false;
  // A new application needs the window open; one already in can always be kept up to date.
  const blocked = !open && form.closed !== null;
  const managed = form.hasOrganizer || (open && application?.decider === 'organizer');
  const needsPublicPage = !managed && !open && !blocked && (await cachedVendorOverview(user)).marketOnly;

  // Answers on file win; otherwise what the vendor told this or another market before.
  const onFile: Answers = Object.fromEntries(
    (application?.answers ?? []).flatMap((line) => (line.value === null ? [] : [[line.question.id, line.value]])),
  );
  const answers: Answers =
    form.submission && !open ? starterAnswers(season.questions, [form.submission], true) : application ? onFile : form.suggested;
  const takes = new Set(form.standings.map((standing) => standing.code as string));
  const category = application?.needsCategory
    ? null
    : application?.category && takes.has(application.category)
      ? application.category
      : form.carry?.category && takes.has(form.carry.category)
        ? form.carry.category
        : defaultCategory(season.categories, form.products);
  const otherHref = otherSeason
    ? `/vendor/markets/apply?market=${encodeURIComponent(form.market.slug)}${otherSeason.season.id ? `&season=${otherSeason.season.id}` : ''}`
    : null;

  const existing: ExistingApplication | null = application
    ? {
        status: application.status,
        days: application.days,
        stallNote: application.stallNote,
        message: application.message,
        sent: application.checklist.flatMap((line) =>
          line.submission
            ? [
                {
                  itemId: line.item.id,
                  documentId: line.submission.documentId,
                  documentLabel: line.submission.documentLabel,
                  status: line.submission.status,
                  note: line.submission.note,
                },
              ]
            : [],
        ),
      }
    : null;

  const documents: LockerDocument[] = form.documents.map((document) => ({
    id: document.id,
    label: document.label,
    contentType: document.contentType,
    size: document.size,
    expiresOn: document.expiresOn,
    expired: document.expired,
    usedBy: document.usedBy,
  }));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{form.market.name}</h1>
          {application && !(application.status === 'pending' && needsAction(application)) ? (
            <ApplicationBadge status={application.status} />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
          <span>{season.name}</span>
          {!open && season.window === 'open' && season.applicationsCloseOn && (
            <span className="font-medium text-zinc-900 dark:text-zinc-100">Apply by {formatDay(season.applicationsCloseOn)}</span>
          )}
          <details className="open:basis-full">
            <summary className="cursor-pointer font-medium text-green-800 dark:text-green-300">Market info</summary>
            <div className="mt-2 space-y-2 break-words">
              {where && <p>{where}</p>}
              {season.startsOn && season.endsOn && (
                <p>
                  {formatDay(season.startsOn)} – {formatDay(season.endsOn)}
                </p>
              )}
              <p>{managed ? 'The organizer reviews applications.' : 'Farmer Markets reviews applications.'}</p>
              {!blocked && !needsPublicPage && !form.submission && intro && intro !== form.offer?.welcome && (
                <p className="whitespace-pre-line">{intro}</p>
              )}
              {form.offer?.welcome && <p className="whitespace-pre-line">{form.offer.welcome}</p>}
              {form.offer && (
                <p>
                  {form.offer.autoDates ? 'Dates are accepted automatically.' : 'The market reviews dates individually.'}{' '}
                  {form.offer.autoProducts ? 'Products are accepted automatically.' : 'The market reviews products individually.'}
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <Link href={`/markets/${form.market.slug}`} target="_blank" rel="noopener" className={`${LINK} inline-flex items-center gap-1`}>
                  Market page
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </Link>
                {form.offer?.handbook && /^https?:\/\//i.test(form.offer.handbook) && (
                  <a href={form.offer.handbook} target="_blank" rel="noopener noreferrer" className={LINK}>
                    Vendor handbook<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
              </div>
            </div>
          </details>
        </div>
      </header>

      {otherSeason && otherHref ? (
        !otherSeason.season.configured && otherSeason.status === null && otherSeason.open && application?.status === 'approved' ? (
          <Callout tone="success" title={`The ${otherSeason.season.name} is open`}>
            <p>Reuse your answers and valid documents.</p>
            <div className="mt-2">
              <ReapplyButton
                slug={form.market.slug}
                seasonId={otherSeason.season.id}
                seasonName={otherSeason.season.name}
                marketName={form.market.name}
              />
            </div>
          </Callout>
        ) : (
          <Link href={otherHref} className={`${LINK} text-sm`}>
            {otherSeason.status ? 'View application' : 'Apply'} · {otherSeason.season.name}
          </Link>
        )
      ) : null}

      {application?.status === 'waitlisted' ? (
        <div className="space-y-2">
          <Callout tone="waiting" title={`Waitlist position ${application.waitlist?.place ?? 1}`}>
            We’ll email you if a spot opens.
          </Callout>
          {application.decisionNote ? <NoteFrom who="Note from the market">{application.decisionNote}</NoteFrom> : null}
        </div>
      ) : null}
      {application?.status === 'denied' && application.decisionNote && (
        <NoteFrom who="Note from the reviewer">{application.decisionNote}</NoteFrom>
      )}
      {!blocked && !needsPublicPage && (application?.status === 'denied' || application?.status === 'withdrawn') && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">You can edit and reapply while applications are open.</p>
      )}
      {listed && season.status !== 'upcoming' && form.profileLive && (
        <Callout tone="success" title={application?.confirmed ? 'Confirmed and listed by the market' : 'Listed on the market page'} />
      )}
      {!managed && application?.waitingOnProfile && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Farmer Markets will review your application once your public profile is approved.
        </p>
      )}

      {needsPublicPage ? (
        <Callout title="This market has no organizer on Farmer Markets">
          Your profile is private. To apply at this listing,{' '}
          <Link href="/vendor/profile" className={LINK}>
            request a public page
          </Link>{' '}
          first.
        </Callout>
      ) : blocked ? (
        season.paused ? (
          <Callout title="Applications are paused" />
        ) : form.closed === 'not_yet' && season.applicationsOpenOn ? (
          <Callout title={`Applications for the ${season.name} open on ${formatDay(season.applicationsOpenOn!)}`} />
        ) : form.closed === 'closed' && (season.applicationsCloseOn || season.endsOn) ? (
          <Callout title={`Applications for the ${season.name} closed on ${formatDay(season.applicationsCloseOn ?? season.endsOn!)}`} />
        ) : (
          <Callout title="Applications are closed" />
        )
      ) : (
        <ApplicationForm
          key={`${form.market.slug}:${season.id ?? 'default'}:${application?.id ?? 'new'}:${form.revision}:${open}`}
          offer={form.offer}
          managed={managed}
          suggestions={form.suggestions}
          reusable={form.reusable}
          conflicts={form.conflicts}
          revision={form.revision}
          catalog={form.catalog}
          draft={form.draft}
          submission={open ? form.submission : null}
          decisions={form.decisions}
          slug={form.market.slug}
          seasonId={season.id}
          questions={season.questions}
          answers={answers}
          suggested={application ? [] : Object.keys(form.suggested)}
          categories={form.standings.map((standing) => ({ code: standing.code, label: PRODUCT_LABELS[standing.code], full: standing.full }))}
          category={category}
          carry={
            application || !form.carry ? null : { days: form.carry.days, stallNote: form.carry.stallNote, seasonName: form.carry.seasonName }
          }
          items={form.checklist.items}
          existing={existing}
          documents={documents}
          documentsEnabled={form.documentsEnabled}
          limits={{ maxDocumentBytes: MAX_DOCUMENT_BYTES, documentTypes: DOCUMENT_CONTENT_TYPES }}
        />
      )}
    </div>
  );
}
