import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertCircle, BadgeCheck, CalendarDays, CalendarRange, Clock, FileText, ListOrdered, MapPin, Pencil, RotateCcw, Tent } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { applicationHref, missingCategory, missingQuestions } from '@/lib/vendorDashboard';
import { attendanceLabel } from '@/lib/vendorRules';
import type { VendorApplicationView } from '@/lib/vendors';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/dashboard/DocBits';
import { ApplicationBadge, NoteFrom, place, plural } from '@/components/vendor/bits';
import { MarketPicker } from '@/components/vendor/MarketPicker';
import { SuggestedList } from '@/components/vendor/SuggestedMarkets';
import { WithdrawButton } from '@/components/vendor/WithdrawButton';
import { ReapplyButton } from '@/components/vendor/ReapplyButton';
import { cn } from '@/lib/utils';
import { actionHref, cachedVendorOverview, needsAction, needsDocument } from '../_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your markets',
  robots: { index: false, follow: false },
};

const PRIMARY_SMALL = 'h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:h-9 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600';

export default async function VendorMarketsPage() {
  const user = await requireOrganizer('/vendor/markets');
  const overview = await cachedVendorOverview(user);
  // Anything that needs the vendor comes first; otherwise newest first, as loaded.
  const applications = [...overview.applications].sort((a, b) => Number(needsAction(b)) - Number(needsAction(a)));
  const appliedSlugs = overview.applications.flatMap((application) =>
    application.market && application.status !== 'withdrawn' ? [application.market.slug] : [],
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Markets" />

      <section aria-labelledby="apply">
        <h2 id="apply" className="scroll-mt-16 text-lg font-semibold tracking-tight">
          Apply to a market
        </h2>
        <div className="mt-3">
          <MarketPicker appliedSlugs={appliedSlugs} hideLabel />
        </div>
        {overview.suggestedMarkets.length > 0 ? (
          <div className="mt-4">
            <h3 className="text-sm font-medium">From your invitation</h3>
            <SuggestedList markets={overview.suggestedMarkets} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="applications" className="space-y-3">
        <h2 id="applications" className="text-lg font-semibold tracking-tight">
          Your applications
        </h2>
        {applications.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">No applications yet.</p>
        ) : (
          <ul className="divide-y border-t">
            {applications.map((application) => (
              <li key={application.id}>
                <ApplicationRow application={application} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ApplicationRow({ application }: { application: VendorApplicationView }) {
  const { market, status, progress, season } = application;
  const open = !application.past && (status === 'pending' || status === 'approved' || status === 'waitlisted');
  const count = missingQuestions(application);
  const attention = needsDocument(application);
  const where = place(market);
  const days = attendanceLabel(application.days);
  const rejected = application.checklist.filter((line) => line.submission?.status === 'rejected');
  const applyHref = market ? (open ? applicationHref(application) : applicationHref({ market, season: null })) : null;
  const name = market?.name ?? 'A market no longer in the directory';

  return (
    <article className="py-5">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold break-words">
              {applyHref ? (
                <Link href={applyHref} className="hover:underline">
                  {name}
                </Link>
              ) : (
                name
              )}
            </h3>
            {where ? (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                {where}
              </p>
            ) : null}
          </div>
          {!application.past && !(status === 'pending' && needsAction(application)) && <ApplicationBadge status={status} />}
        </div>

        {season ? (
          <p className="flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            <CalendarRange aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
            {application.past
              ? status === 'approved'
                ? `You sold here in the ${season.name}.`
                : `You applied for the ${season.name}, which has ended.`
              : status === 'approved' && season.status === 'upcoming'
                ? `You are in for the ${season.name}. You show on the market page when it starts.`
                : season.name}
          </p>
        ) : null}

        {status === 'waitlisted' && !application.past ? (
          <p className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <ListOrdered aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Waitlist position {application.waitlist?.place ?? 1}. We’ll email you if a spot opens.</span>
          </p>
        ) : null}
        {status === 'waitlisted' && !application.past && application.decisionNote ? (
          <NoteFrom who="Note from the market">{application.decisionNote}</NoteFrom>
        ) : null}

        {application.reapply && market ? (
          <div className="py-2">
            <p className="text-sm font-medium text-green-950 dark:text-green-100">The {application.reapply.seasonName} is open</p>
            <p className="mt-0.5 mb-2 text-sm text-green-900 dark:text-green-200">Reuse your answers and valid documents.</p>
            <ReapplyButton
              slug={market.slug}
              seasonId={application.reapply.seasonId}
              seasonName={application.reapply.seasonName}
              marketName={market.name}
            />
          </div>
        ) : null}

        {application.confirmed && !application.past && season?.status !== 'upcoming' ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-green-800 dark:text-green-300">
            <BadgeCheck aria-hidden="true" className="size-4 shrink-0" />
            Confirmed by the market
          </p>
        ) : null}

        {days || application.stallNote ? (
          <dl className="grid gap-1.5 text-sm">
            {days ? (
              <div className="flex items-start gap-2">
                <dt className="flex shrink-0 items-center text-zinc-400">
                  <CalendarDays aria-hidden="true" className="mt-0.5 size-4" />
                  <span className="sr-only">Days</span>
                </dt>
                <dd className="min-w-0 text-zinc-700 dark:text-zinc-300">{days}</dd>
              </div>
            ) : null}
            {application.stallNote ? (
              <div className="flex items-start gap-2">
                <dt className="flex shrink-0 items-center text-zinc-400">
                  <Tent aria-hidden="true" className="mt-0.5 size-4" />
                  <span className="sr-only">Stall</span>
                </dt>
                <dd className="min-w-0 break-words text-zinc-700 dark:text-zinc-300">{application.stallNote}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {status === 'pending' && !count && !application.past ? (
          <p className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <Clock aria-hidden="true" className="size-4 shrink-0" />
            {application.waitingOnProfile
              ? 'Awaiting profile approval'
              : application.decider === 'organizer'
                ? 'Under market review'
                : 'Under Farmer Markets review'}
          </p>
        ) : null}

        {status === 'denied' && application.decisionNote ? <NoteFrom who="Note from the reviewer">{application.decisionNote}</NoteFrom> : null}

        {open && progress.active > 0 ? <ChecklistSummary application={application} /> : null}

        {open && rejected.length > 0 ? (
          <ul className="space-y-2 text-sm">
            {rejected.map((line) => (
              <li key={line.item.id}>
                <p className="flex items-start gap-2 font-medium text-red-800 dark:text-red-300">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 break-words">{line.item.label} needs a new document</span>
                </p>
                {line.submission?.note ? (
                  <p className="mt-0.5 pl-6 break-words whitespace-pre-line text-zinc-700 dark:text-zinc-300">{line.submission.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {market ? (
        <div className="mt-3 flex flex-wrap-reverse items-center gap-2 sm:flex-row-reverse sm:justify-end">
          {open ? <WithdrawButton applicationId={application.id} marketName={market.name} listed={status === 'approved'} /> : null}
          {application.past && application.reapply ? null : (
            <Link
              href={open ? actionHref(application) : applyHref!}
              className={cn(buttonVariants(), PRIMARY_SMALL)}
              aria-label={`${count ? 'Answer questions for' : open ? 'Edit' : 'Apply again to'} ${market.name}`}
            >
              {open ? <Pencil aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
              {open
                ? count
                  ? `Answer ${plural(count, 'question', 'questions')}`
                  : missingCategory(application)
                    ? 'Choose a product'
                    : attention
                      ? 'Add documents'
                      : 'Edit application'
                : 'Apply again'}
            </Link>
          )}
        </div>
      ) : open ? (
        <div className="border-t border-zinc-200 p-3 sm:flex sm:justify-end sm:px-5 dark:border-zinc-800">
          <WithdrawButton applicationId={application.id} marketName="this market" listed={status === 'approved'} />
        </div>
      ) : null}
    </article>
  );
}

function ChecklistSummary({ application }: { application: VendorApplicationView }) {
  const { progress } = application;
  const parts = [
    progress.approved ? `${progress.approved} approved` : null,
    progress.waiting ? `${progress.waiting} waiting` : null,
    progress.rejected ? `${progress.rejected} need a new one` : null,
    progress.missingRequired ? `${progress.missingRequired} required missing` : null,
  ].filter(Boolean);
  const warn = progress.missingRequired > 0 || progress.rejected > 0;
  return (
    <p className={cn('flex items-start gap-2 text-sm', warn ? 'text-amber-900 dark:text-amber-200' : 'text-zinc-600 dark:text-zinc-400')}>
      <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {plural(progress.active, 'document asked for', 'documents asked for')}
        {parts.length ? `: ${parts.join(', ')}.` : '.'}
      </span>
    </p>
  );
}
