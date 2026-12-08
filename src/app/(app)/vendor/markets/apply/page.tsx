import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowUpRight, CalendarRange, MapPin, UserCheck } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { applicationFormFor } from '@/lib/vendors';
import { DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_BYTES } from '@/lib/vendorProfile';
import { ApplicationForm, type ExistingApplication } from '@/components/vendor/ApplicationForm';
import { ApplicationBadge, Callout, LINK, NoteFrom, formatDay, place, type LockerDocument } from '@/components/vendor/bits';
import { ReapplyButton } from '@/components/vendor/ReapplyButton';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { defaultCategory, type Answers } from '@/lib/seasonRules';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Apply to a market',
  robots: { index: false, follow: false },
};

export default async function ApplyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { market: raw, season: rawSeason } = await searchParams;
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const seasonParam = typeof rawSeason === 'string' && /^[0-9a-f-]{36}$/.test(rawSeason) ? rawSeason : null;
  if (!slug) redirect('/vendor/markets');
  const [user, market] = await Promise.all([requireOrganizer(`/vendor/markets/apply?market=${encodeURIComponent(slug)}`), getPublishedMarket(slug)]);
  if (!market) notFound();
  const form = await applicationFormFor(user, market, seasonParam);
  // Someone who has not started yet gets the one-screen start, with this market already picked.
  if ((form.profileState === 'none' || form.profileState === 'draft') && !form.application) {
    redirect(`/vendor?market=${encodeURIComponent(market.slug)}`);
  }

  const application = form.application;
  const listed = application?.status === 'approved';
  const where = place(form.market);
  const intro = form.checklist.settings.intro;
  const { season, otherSeason } = form;
  const open = application ? ['pending', 'approved', 'waitlisted'].includes(application.status) : false;
  // A new application needs the window open; one already in can always be kept up to date.
  const blocked = !open && form.closed !== null;

  // Answers on file win; otherwise what the vendor told this or another market before.
  const onFile: Answers = Object.fromEntries(
    (application?.answers ?? []).flatMap((line) => (line.value === null ? [] : [[line.question.id, line.value]])),
  );
  const answers: Answers = application ? onFile : form.suggested;
  const takes = new Set(form.standings.map((standing) => standing.code as string));
  const category =
    application?.category && takes.has(application.category)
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
        <p className="text-sm font-medium text-green-700 dark:text-green-400">{application ? 'Your application' : 'Apply to sell at'}</p>
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{form.market.name}</h1>
          {application ? <ApplicationBadge status={application.status} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
          {where ? (
            <span className="flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              {where}
            </span>
          ) : null}
          <Link href={`/markets/${form.market.slug}`} target="_blank" rel="noopener" className={`${LINK} inline-flex items-center gap-1`}>
            Market page
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </Link>
        </div>
        <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <CalendarRange aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
          <span>
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{season.name}</span>
            {season.startsOn && season.endsOn ? `, ${formatDay(season.startsOn)} to ${formatDay(season.endsOn)}` : ''}
            {season.window === 'open' && season.applicationsCloseOn ? `. Apply by ${formatDay(season.applicationsCloseOn)}.` : ''}
          </span>
        </p>
        <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <UserCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
          {form.hasOrganizer
            ? 'The market’s organizer reviews this.'
            : 'Farmer Markets reviews this because the market has no organizer here yet.'}
        </p>
      </header>

      {otherSeason && otherHref ? (
        otherSeason.status === null && otherSeason.open && application?.status === 'approved' ? (
          <Callout tone="success" title={`The ${otherSeason.season.name} is open`}>
            <p>Apply again with one tap. Your answers and the documents that are still valid come along.</p>
            <div className="mt-2">
              <ReapplyButton slug={form.market.slug} seasonId={otherSeason.season.id} seasonName={otherSeason.season.name} marketName={form.market.name} />
            </div>
          </Callout>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {otherSeason.status
              ? `You also have an application for the ${otherSeason.season.name}.`
              : `This market is also taking applications for the ${otherSeason.season.name}.`}{' '}
            <Link href={otherHref} className={LINK}>
              {otherSeason.status ? 'Open it' : 'Apply for it'}
            </Link>
          </p>
        )
      ) : null}

      {application?.status === 'waitlisted' ? (
        <div className="space-y-2">
          <Callout tone="waiting" title={`You are number ${application.waitlist?.place ?? 1} on the wait-list`}>
            The market does not have a spot for you right now. There is nothing you need to do: if one opens, the market can approve you with
            one tap and we email you right away.
          </Callout>
          {application.decisionNote ? <NoteFrom who="Note from the market">{application.decisionNote}</NoteFrom> : null}
        </div>
      ) : null}
      {application?.status === 'denied' ? (
        <div className="space-y-2">
          <Callout title="This application was not approved">You can change it and send it again.</Callout>
          {application.decisionNote ? <NoteFrom who="Note from the reviewer">{application.decisionNote}</NoteFrom> : null}
        </div>
      ) : null}
      {application?.status === 'withdrawn' ? <Callout title="You withdrew this application">Send it again any time.</Callout> : null}
      {listed && season.status === 'upcoming' ? (
        <Callout tone="success" title={`You are in for the ${season.name}`}>You will show on the market page when that season starts.</Callout>
      ) : null}
      {application?.confirmed && season.status !== 'upcoming' ? (
        <Callout tone="success" title="Confirmed by the market">You are listed on the market page.</Callout>
      ) : null}
      {listed && !application?.confirmed && season.status !== 'upcoming' ? <Callout tone="success" title="You are listed at this market" /> : null}
      {application?.waitingOnProfile ? (
        <Callout tone="waiting" title="Waiting on your profile">
          The market will see this once your profile is approved.{' '}
          <Link href="/vendor/profile" className={LINK}>
            Check your profile
          </Link>
        </Callout>
      ) : null}

      {blocked ? (
        form.closed === 'not_yet' ? (
          <Callout title={`Applications for the ${season.name} open on ${formatDay(season.applicationsOpenOn!)}`}>Come back then to apply.</Callout>
        ) : form.closed === 'closed' ? (
          <Callout title={`Applications for the ${season.name} closed on ${formatDay(season.applicationsCloseOn!)}`}>
            Check back when the market opens its next season.
          </Callout>
        ) : (
          <Callout title="This market is not taking vendor applications right now">Check back later, or look for another market you sell at.</Callout>
        )
      ) : (
        <>
          {intro ? (
            <figure className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <figcaption className="text-xs font-medium text-zinc-500 dark:text-zinc-400">From the market</figcaption>
              <blockquote className="mt-1 text-[15px] leading-7 break-words whitespace-pre-line text-zinc-800 dark:text-zinc-200">{intro}</blockquote>
            </figure>
          ) : null}

          <ApplicationForm
            key={`${season.id ?? 'default'}:${application?.id ?? 'new'}`}
            slug={form.market.slug}
            seasonId={season.id}
            seasonName={season.name}
            questions={season.questions}
            answers={answers}
            suggested={application ? [] : Object.keys(form.suggested)}
            categories={form.standings.map((standing) => ({ code: standing.code, label: PRODUCT_LABELS[standing.code], full: standing.full }))}
            category={category}
            carry={application || !form.carry ? null : { days: form.carry.days, stallNote: form.carry.stallNote, seasonName: form.carry.seasonName }}
            items={form.checklist.items}
            existing={existing}
            documents={documents}
            documentsEnabled={form.documentsEnabled}
            limits={{ maxDocumentBytes: MAX_DOCUMENT_BYTES, documentTypes: DOCUMENT_CONTENT_TYPES }}
          />
        </>
      )}
    </div>
  );
}
