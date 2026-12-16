import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight, Clock, Images, Mail, MapPin, MessageSquareWarning, Pencil, ShieldCheck, Users, LayoutGrid, ClipboardCheck } from 'lucide-react';
import {
  VISITS_WINDOW_DAYS,
  claimsForUser,
  getMarketsByIds,
  getPublishedMarket,
  isAdmin,
  organizerPreviewMarket,
  requireOrganizer,
} from '@/lib/organizer';
import { marketQuestions } from '@/lib/marketOnboarding';
import { listingEditsFromMarket } from '@/lib/organizerOverlay';
import { marketScheduleLabels } from '@/lib/seo';
import { getShopperUpdates } from '@/lib/marketUpdatesLayer';
import { MAX_OPEN_UPDATES, MAX_UPDATE_LENGTH } from '@/lib/marketUpdateRules';
import { marketDaysFor } from './_lib/marketDays';
import type { DayTotals } from '@/lib/dashboardDay';
import { usToday } from '@/lib/offeringDays';
import { QuickUpdate } from '@/components/organizer/updates/UpdatesManager';
import { MarketList } from '@/components/organizer/dashboard/MarketList';
import { MarketDay } from '@/components/organizer/dashboard/MarketDay';
import { SECTION_LABELS, mergeListingEdits } from '@/lib/listingEdits';
import { getVendorForUser } from '@/lib/vendors';
import { buttonVariants } from '@/components/ui/button';
import { formatTime } from '@/components/admin/format';
import { WEEKDAY_SHORT } from '@/components/organizer/editor/labels';
import { Panel, TimeAgo } from '@/components/admin/bits';
import { StatusBadge } from '@/components/organizer/dashboard/StatusBadge';
import { ClaimSearch } from '@/components/organizer/dashboard/ClaimSearch';
import { cn } from '@/lib/utils';
import { cachedOrganizerOverview, type OrganizerHomeMarket } from './_lib/overview';
import { openInvitesFor } from '@/lib/teams';
import { marketSettingsMap } from '@/lib/marketSettings';
import { setupChecklists, type SetupChecklist as SetupState } from '@/lib/setupChecklist';
import { absoluteUrl } from '@/lib/site';
import { ROLE_LABELS, ROLE_SUMMARIES } from '@/lib/marketRoles';
import { RolePill } from '@/components/organizer/team/RolePill';
import { SetupChecklist } from '@/components/organizer/dashboard/SetupChecklist';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Organizer dashboard',
  robots: { index: false, follow: false },
};

const PRIMARY = 'bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700';
const LINK = 'font-medium text-green-700 underline-offset-2 hover:underline dark:text-green-400';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/New_York',
});

function place(market: { city?: string; state?: string } | undefined): string {
  return [market?.city, market?.state].filter(Boolean).join(', ');
}

export default async function DashboardPage() {
  const user = await requireOrganizer('/dashboard');
  const preview = await organizerPreviewMarket(user);
  const [summaries, allClaims, teamInvites] = await Promise.all([
    cachedOrganizerOverview(user),
    preview ? [] : claimsForUser(user.id),
    preview ? [] : openInvitesFor(user),
  ]);
  const offerPreview = isAdmin(user) && !preview;

  // Someone who only sells at markets signed in from the header: their work
  // is in the vendor area, not on an empty organizer overview.
  if (!isAdmin(user) && summaries.length === 0 && allClaims.length === 0 && teamInvites.length === 0 && (await getVendorForUser(user.id))) {
    redirect('/vendor');
  }

  // Only the newest claim per market matters, and only while it is still open
  // or was turned down for a market this account does not manage yet.
  const managed = new Set(summaries.map(({ market }) => market.id));
  const seen = new Set<string>();
  const claims = allClaims.filter((claim) => {
    if (seen.has(claim.marketId)) return false;
    seen.add(claim.marketId);
    return claim.status !== 'approved' && !managed.has(claim.marketId);
  });
  const claimMarkets = new Map((await getMarketsByIds(claims.map((claim) => claim.marketId))).map((market) => [market.id, market]));

  const hasMarkets = summaries.length > 0;
  // Keep the sidebar alphabetical and surface markets with decisions first here.
  const orderedMarkets = summaries.slice().sort((a, b) => Number(b.vendorsWaiting > 0) - Number(a.vendorsWaiting > 0));
  const teamIds = summaries.filter((summary) => !summary.awaitingClaim).map((summary) => summary.market.id);
  const marketSettings = marketSettingsMap(teamIds);
  const [setup, settings, days] = await Promise.all([
    preview ? new Map<string, SetupState>() : marketSettings.then((flags) => setupChecklists(summaries, flags)),
    marketSettings,
    marketDaysFor(summaries),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className={cn('text-2xl font-semibold tracking-tight', summaries.length === 1 && 'sr-only')}>
        {hasMarkets ? 'Your markets' : teamInvites.length ? 'Join a market' : 'Claim your market'}
      </h1>
      {hasMarkets ? (
        <MarketList
          markets={orderedMarkets.map((summary) => ({
            slug: summary.market.slug,
            name: summary.market.name,
            waiting: summary.vendorsWaiting,
            card: (
              <MarketCard
                summary={summary}
                days={days.get(summary.market.id)}
                setup={setup.get(summary.market.id) ?? null}
                direct={!summary.awaitingClaim && summary.role !== 'helper' && !isAdmin(user) && !settings.get(summary.market.id)?.reviewRequired}
              />
            ),
          }))}
        />
      ) : teamInvites.length > 0 ? null : (
        <GettingStarted />
      )}

      {teamInvites.length > 0 ? (
        <Panel title={teamInvites.length === 1 ? 'You are invited' : 'Your invitations'}>
          <ul className="divide-y">
            {teamInvites.map((invite) => (
              <li key={invite.id} className="flex flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium">{invite.market.name}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Join as {ROLE_LABELS[invite.role].toLowerCase()}. {ROLE_SUMMARIES[invite.role]}
                  </p>
                </div>
                <Link href={`/dashboard/join/${invite.id}`} className={cn(buttonVariants(), PRIMARY, 'h-11 shrink-0 sm:h-9')}>
                  See invitation
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {claims.length > 0 ? (
        <Panel title="Your claims">
          <ul className="divide-y">
            {claims.map((claim) => {
              const market = claimMarkets.get(claim.marketId);
              const where = place(market);
              return (
                <li key={claim.id} className="space-y-2 px-4 py-3 text-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {market ? (
                          <Link href={`/markets/${market.slug}`} className="hover:underline">
                            {market.name}
                          </Link>
                        ) : (
                          'A market no longer in the directory'
                        )}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {[where, `Sent ${dateFormat.format(claim.createdAt)}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <StatusBadge status={claim.status === 'pending' ? 'pending' : 'rejected'} />
                  </div>
                  {claim.status === 'pending' ? (
                    <p className="text-zinc-600 dark:text-zinc-400">
                      Expect an email within two business days.
                    </p>
                  ) : (
                    <div className="rounded-md bg-zinc-50 px-3 py-2.5 text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300">
                      {claim.reviewNote ? (
                        <p className="whitespace-pre-line">
                          <span className="font-medium">Note from our team: </span>
                          {claim.reviewNote}
                        </p>
                      ) : (
                        <p>We could not confirm that you run this market.</p>
                      )}
                      {market ? (
                        <p className="mt-1.5">
                          <Link href={`/dashboard/claim?market=${market.slug}`} className={LINK}>
                            Update your claim
                          </Link>
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}

      {offerPreview ? (
        <Panel title="Preview as an organizer">
          <div className="space-y-3 px-4 py-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Only admins see this. Pick any market to see this dashboard the way its organizer would after their claim is approved.
            </p>
            <ClaimSearch purpose="preview" />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}

const ACTION = cn(buttonVariants({ variant: 'outline' }), 'h-11 px-3');
const TEXT_ACTION = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-green-700 hover:underline dark:text-green-400';

async function MarketCard({ summary, setup, direct, days }: {
  summary: OrganizerHomeMarket;
  setup: SetupState | null;
  direct: boolean;
  days?: Record<string, DayTotals>;
}) {
  const { recentVisits, pending, lastApprovedAt, lastRejected, photos, awaitingClaim, role, firstApplication, vendorsWaiting } = summary;
  const helper = role === 'helper';
  const manage = !awaitingClaim && !helper;
  // Use the same published hours, vendors and shopper notes as the public page.
  // These layers share request-scoped reads across all markets on the account.
  const [published, updates] = await Promise.all([
    getPublishedMarket(summary.market.slug),
    manage ? getShopperUpdates(summary.market.id) : [],
  ]);
  const market = published ?? summary.market;
  const base = `/dashboard/markets/${market.slug}`;
  const today = usToday().from;
  const listing = listingEditsFromMarket(market, today);
  const { schedules, season, exceptions, status } = listing;
  const draftHours = awaitingClaim ? summary.ownDraft?.schedules : undefined;
  const settingUp = awaitingClaim || setup?.steps.some((step) => step.key === 'listing' && !step.done);
  const missingDetails = (awaitingClaim || role === 'owner' || role === 'manager') && (!pending || summary.ownDraft)
    && marketQuestions(mergeListingEdits(listing, summary.ownDraft ?? {}), market).length > 0;
  const offerQuestions = settingUp && missingDetails;
  const listed = market.vendor_profiles?.length ?? 0;
  const hasVendorActivity = Boolean(days || listed || firstApplication || helper);
  const inviting = !hasVendorActivity && setup?.steps.some((step) => step.key === 'vendors' && !step.done);
  const now = new Date().toISOString();
  const where = place(market);
  const sections = pending?.sections.map((section) => SECTION_LABELS[section]) ?? [];
  // A rejection only matters until the next update is sent.
  const rejection = pending ? null : lastRejected;

  return (
    <article className="overflow-hidden rounded-2xl border bg-white shadow-xs dark:bg-zinc-900">
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-44">
            <h2 className="text-xl font-semibold tracking-tight wrap-anywhere sm:text-2xl">
              <Link href={`/dashboard/markets/${market.slug}`} className="hover:underline">
                {market.name}
              </Link>
            </h2>
            {where ? (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                {where}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row">
            {role && role !== 'owner' ? <RolePill role={role} /> : null}
            {awaitingClaim ? <ConfirmingPill /> : pending && !helper ? <StatusBadge status="pending" /> : <LivePill />}
          </div>
        </div>

        {/* The pill already says Live; the lines below only add what it cannot. */}

        {awaitingClaim ? (
          <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
            <span>
              {summary.ownDraft ? 'Edits saved. ' : ''}Changes go live after approval, usually within two business days.
            </span>
          </p>
        ) : pending && !helper ? (
          <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              Update waiting for review since {dateFormat.format(pending.createdAt)}
              {sections.length > 0 ? `: ${sections.join(', ')}` : ''}.
            </span>
          </p>
        ) : null}

        {rejection && !helper ? (
          <div className="flex gap-2.5 rounded-md bg-zinc-50 px-3 py-2.5 text-sm dark:bg-zinc-800/60">
            <MessageSquareWarning aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <div className="min-w-0">
              <p className="font-medium">
                The last update was not approved
                {rejection.reviewedAt ? (
                  <span className="font-normal text-zinc-500 dark:text-zinc-400"> on {dateFormat.format(rejection.reviewedAt)}</span>
                ) : null}
              </p>
              <p className="mt-0.5 whitespace-pre-line text-zinc-700 dark:text-zinc-300">
                {rejection.note || 'Check the details and send it again.'}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {manage && firstApplication ? (
        <Link
          href={`${base}/vendors/${firstApplication.id}`}
          className="mx-4 mb-4 flex items-center gap-3 rounded-xl bg-green-800 p-4 text-white hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 sm:mx-5 sm:mb-5"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15 text-xl font-semibold tabular-nums">
            {vendorsWaiting}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{vendorsWaiting === 1 ? 'Application waiting' : 'Applications waiting'}</span>
            <span className="block wrap-anywhere text-sm text-green-50">Review {firstApplication.name}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      ) : null}

      <section aria-label="Market day" className="border-t bg-zinc-50/70 px-4 py-4 sm:px-5 dark:bg-zinc-800/40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {draftHours?.length ? (
            <div className="flex min-w-0 items-start gap-3">
              <CalendarDays aria-hidden="true" className="mt-1 size-5 shrink-0 text-green-700 dark:text-green-400" />
              <div>
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Saved hours · Awaiting approval</p>
                {draftHours.map((row, index) => (
                  <p key={index} className="mt-1 text-sm font-medium">
                    {row.weekdays.map((day) => WEEKDAY_SHORT[day]).join(', ')} · {formatTime(row.opens)} – {formatTime(row.closes)}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <MarketDay
              hours={{ schedules, season, exceptions, status }}
              today={today}
              days={days}
              fallback={schedules?.length ? 'No upcoming hours listed' : marketScheduleLabels(market).join(' · ')}
            />
          )}
          {inviting ? (
            <Link href={base + '/vendors'} className={ACTION}><Users aria-hidden="true" /> Vendors</Link>
          ) : !awaitingClaim && hasVendorActivity ? (
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Link href={`${base}/stalls?tab=checkin`} className={cn(ACTION, (!firstApplication || helper) && PRIMARY)}>
                <ClipboardCheck aria-hidden="true" /> Check in
              </Link>
              {manage ? (
                <Link href={`${base}/stalls?tab=assign`} className={ACTION}>
                  <LayoutGrid aria-hidden="true" /> Stalls
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
        {manage && !inviting ? (
          <div className="mt-3 -mb-2 flex flex-wrap items-center justify-between gap-x-4 border-t pt-1">
            <Link href={listed ? `${base}/vendors?tab=vendors` : `${base}/vendors`} className={TEXT_ACTION}>
              <Users aria-hidden="true" className="size-4" /> Vendors{listed ? ` (${listed})` : ''}
            </Link>
            {setup && !setup.accepting ? (
              <Link href={`${base}/vendors?tab=checklist`} className={TEXT_ACTION}>Applications paused</Link>
            ) : hasVendorActivity ? (
              <Link href={`${base}/messages`} className={TEXT_ACTION}>
                <Mail aria-hidden="true" className="size-4" /> Message vendors
              </Link>
            ) : (
              <Link href={`${base}/roster`} className={TEXT_ACTION}>Import vendors</Link>
            )}
          </div>
        ) : null}
      </section>

      {setup ? (
        <SetupChecklist
          slug={market.slug}
          marketName={market.name}
          applyUrl={absoluteUrl(`/markets/${market.slug}/apply`)}
          setup={setup}
          address={market.address}
          hours={schedules?.length
            ? schedules.map((row) => `${row.weekdays.map((day) => WEEKDAY_SHORT[day]).join(', ')} · ${formatTime(row.opens)} – ${formatTime(row.closes)}`)
            : marketScheduleLabels(market)}
        />
      ) : null}

      <section className="space-y-2 border-t px-4 pb-4 pt-2 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 className="font-semibold">Public listing</h3>
          <Link href={`/markets/${market.slug}`} target="_blank" rel="noopener" className={TEXT_ACTION}
            aria-label={`View page for ${market.name} (opens in a new tab)`}>
            View page <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        {updates.map((update) => (
          <Link key={update.id} href={`${base}/updates`} className="block rounded-lg border-l-4 border-green-600 bg-green-50 px-3 py-2 text-sm dark:bg-green-950/40">
            <span className="block text-xs font-medium text-green-800 dark:text-green-300">
              {update.startsAt <= now ? 'Showing to shoppers' : 'Scheduled update'}
            </span>
            <span className="block wrap-anywhere">{update.body}</span>
          </Link>
        ))}
        {!helper ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {manage && updates.length < MAX_OPEN_UPDATES ? (
              <QuickUpdate slug={market.slug} name={market.name} maxLength={MAX_UPDATE_LENGTH} />
            ) : null}
            <Link href={`${base}#hours`} className={ACTION}><Pencil aria-hidden="true" /> Edit hours</Link>
            <Link href={`${base}#photos`} className={ACTION}>
              <Images aria-hidden="true" /> {photos.live + photos.waiting ? 'Photos' : 'Add photos'}
            </Link>
            {offerQuestions && !rejection ? (
              <Link href={base + '?setup=1'} className={cn(ACTION, awaitingClaim && 'col-span-2', !firstApplication && PRIMARY)}>Finish listing</Link>
            ) : (
              <Link href={base} className={ACTION}>{rejection ? 'Fix listing' : 'Edit listing'}</Link>
            )}
          </div>
        ) : (
          <Link href={base} className={ACTION}>View market details</Link>
        )}
        <p className="flex flex-wrap gap-x-3 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
          {!settingUp && missingDetails && !rejection ? (
            <Link href={base + '?setup=1'} className={LINK}>Add missing details</Link>
          ) : null}
          <span>{recentVisits.toLocaleString('en-US')} {recentVisits === 1 ? 'visitor' : 'visitors'} in {VISITS_WINDOW_DAYS} days</span>
          <span>
            {photos.live} {photos.live === 1 ? 'photo' : 'photos'}
            {photos.waiting > 0 && !helper ? ` · ${photos.waiting} in review` : ''}
          </span>
          {lastApprovedAt ? <span>{direct ? 'Updated' : 'Approved'} <TimeAgo date={lastApprovedAt} /></span> : null}
        </p>
      </section>
    </article>
  );
}

function ConfirmingPill() {
  return (
    <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
      <Clock aria-hidden="true" className="size-3.5" />
      Confirming your claim
    </span>
  );
}

function LivePill() {
  return (
    <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-xs font-medium text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200">
      <CheckCircle2 aria-hidden="true" className="size-3.5" />
      Live
    </span>
  );
}

function GettingStarted() {
  return (
    <section aria-label="Find your market" className="rounded-xl border bg-white p-5 sm:p-6 dark:bg-zinc-900">
      <ClaimSearch notListedHref={null} />
      <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        Market missing?{' '}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- native fragment navigation activates the form’s CSS :target */}
        <a href="/for-market-operators#list-a-market" className={LINK}>Request a listing</a>
      </p>
      <Link href="/vendor" className={cn(TEXT_ACTION, 'mt-2')}>
        Selling at a market? Set up as a vendor <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}
