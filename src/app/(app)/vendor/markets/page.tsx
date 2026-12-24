import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarDays,
  Clock,
  FileText,
  ListOrdered,
  Tent,
} from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { applicationHref, missingCategory, missingQuestions } from '@/lib/vendorDashboard';
import { attendanceLabel } from '@/lib/vendorRules';
import { getApplicationDrafts, type VendorApplicationView } from '@/lib/vendors';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { buttonVariants } from '@/components/ui/button';
import { ApplicationBadge, NoteFrom, place, plural, PRIMARY, resultAction } from '@/components/vendor/bits';
import { discoveryApplications, discoveryOrigin } from '../_lib/discovery';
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

export default async function VendorMarketsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const user = await requireOrganizer('/vendor/markets');
  const [overview, drafts] = await Promise.all([cachedVendorOverview(user), getApplicationDrafts(user)]);
  // Anything that needs the vendor comes first; otherwise newest first, as loaded.
  const applications = [...overview.applications].sort((a, b) => Number(needsAction(b)) - Number(needsAction(a)));
  const origin = await discoveryOrigin(overview);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="sr-only">Markets</h1>
      <Tabs defaultValue={tab === 'applications' ? 'applications' : 'discover'} className="gap-1">
        <TabsList aria-label="Markets" className="w-full">
          <TabsTrigger value="discover">Discover</TabsTrigger>
          <TabsTrigger value="applications">Applications{applications.length + drafts.length > 0 && ` (${applications.length + drafts.length})`}</TabsTrigger>
        </TabsList>
        <TabsContent value="discover" forceMount className="data-[state=inactive]:hidden">
          <div className="mt-3">
            <MarketPicker hideLabel origin={origin} categories={overview.live?.products ?? overview.draft.products} applications={discoveryApplications(overview)}
              drafts={drafts.map(draft => draft.seasonId)} privateOnly={overview.marketOnly} />
          </div>
          {overview.suggestedMarkets.length > 0 ? (
            <div className="mt-4">
              <h3 className="text-sm font-medium">From your invitation</h3>
              <SuggestedList markets={overview.suggestedMarkets} />
            </div>
          ) : null}
        </TabsContent>
        <TabsContent value="applications" className="space-y-4 pt-3">
          {drafts.length > 0 && (
            <section aria-labelledby="drafts">
              <h2 id="drafts" className="text-lg font-semibold tracking-tight">
                Private drafts
              </h2>
              <ul className="mt-2 divide-y rounded-xl border px-4">
                {drafts.map((draft) => (
                  <li key={draft.seasonId}>
                    <Link
                      className="group flex min-h-16 items-center justify-between gap-3 py-2 text-sm"
                      href={`/vendor/markets/apply?market=${encodeURIComponent(draft.slug)}&season=${draft.seasonId}`}
                    >
                      <span className="min-w-0 wrap-anywhere group-hover:underline">
                        {draft.name} · {draft.seasonName}
                      </span>
                      <span className={resultAction(true)}>Resume</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {applications.length > 0 && drafts.length > 0 && <h2 className="text-lg font-semibold">Submitted</h2>}
          {applications.length === 0 && drafts.length === 0 ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">No applications yet.</p>
          ) : applications.length > 0 ? (
            <ul className="divide-y border-t">
              {applications.map((application) => (
                <li key={application.id}>
                  <ApplicationRow application={application} />
                </li>
              ))}
            </ul>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ApplicationRow({ application }: { application: VendorApplicationView }) {
  const { market, status, progress, season } = application;
  const open = !application.past && (status === 'pending' || status === 'approved' || status === 'waitlisted');
  const count = missingQuestions(application);
  const attention = needsDocument(application);
  const where = place(market);
  const days = season?.configured ? '' : attendanceLabel(application.days);
  const rejected = application.checklist.filter((line) => line.submission?.status === 'rejected');
  const applyHref = market ? (!application.past ? applicationHref(application) : applicationHref({ market, season: null })) : null;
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
            <p className="mt-1 text-sm text-muted-foreground">
              {[where, season?.name, application.past && 'Ended'].filter(Boolean).join(' · ')}
            </p>
          </div>
          {!application.past && !(status === 'pending' && needsAction(application)) && <ApplicationBadge status={status} />}
        </div>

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
            {application.reapply.configured ? (
              <Link
                href={`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}&season=${application.reapply.seasonId}`}
                className={cn(buttonVariants(), PRIMARY, 'mt-2')}
              >
                Choose dates and apply
              </Link>
            ) : (
              <>
                <p className="mt-0.5 mb-2 text-sm text-green-900 dark:text-green-200">Reuse your answers and valid documents.</p>
                <ReapplyButton
                  slug={market.slug}
                  seasonId={application.reapply.seasonId}
                  seasonName={application.reapply.seasonName}
                  marketName={market.name}
                />
              </>
            )}
          </div>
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
            {application.decider === 'organizer'
              ? 'Sent to the market organizer for review'
              : application.waitingOnProfile
                ? 'Public profile in review'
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
        <div className="mt-3 flex flex-row-reverse flex-wrap items-center justify-end gap-2">
          {open ? <WithdrawButton applicationId={application.id} marketName={market.name} listed={status === 'approved'} /> : null}
          {application.past && application.reapply ? null : (
            <Link
              href={open ? actionHref(application) : applyHref!}
              className={open && !needsAction(application) ? buttonVariants({ variant: 'outline' }) : cn(buttonVariants(), PRIMARY, 'max-sm:w-auto')}
            >
              {open
                ? count
                  ? `Answer ${plural(count, 'question', 'questions')}`
                  : missingCategory(application)
                    ? 'Choose a product'
                    : attention
                      ? 'Add documents'
                      : season?.configured
                        ? 'View application'
                        : 'Edit application'
                : 'Apply again'}
              <span className="sr-only"> for {market.name}</span>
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
