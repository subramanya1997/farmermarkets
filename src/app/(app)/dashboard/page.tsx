import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight, CheckCircle2, ChevronRight, ClipboardList, Clock, Eye, Images, MapPin, MessageSquareWarning, Pencil, Plus, ShieldCheck, Stamp, Users } from 'lucide-react';
import {
  VISITS_WINDOW_DAYS,
  claimsForUser,
  getMarketsByIds,
  isAdmin,
  organizerPreviewMarket,
  requireOrganizer,
} from '@/lib/organizer';
import { SECTION_LABELS } from '@/lib/listingEdits';
import { getVendorForUser } from '@/lib/vendors';
import { buttonVariants } from '@/components/ui/button';
import { Panel } from '@/components/admin/bits';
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

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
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

  const name = firstName(user.name);
  const hasMarkets = summaries.length > 0;
  const teamIds = summaries.filter((summary) => !summary.awaitingClaim).map((summary) => summary.market.id);
  const [setup, settings] = await Promise.all([preview ? new Map<string, SetupState>() : setupChecklists(summaries), marketSettingsMap(teamIds)]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{name ? `Hi, ${name}` : 'Welcome'}</h1>
        {hasMarkets ? (
          <Link href="/dashboard/claim" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-11 sm:h-9')}>
            <Plus aria-hidden="true" />
            Claim another market
          </Link>
        ) : null}
      </div>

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

      {hasMarkets ? (
        <ul className="space-y-4">
          {summaries.map((summary) => (
            <li key={summary.market.id}>
              <MarketCard
                summary={summary}
                setup={setup.get(summary.market.id) ?? null}
                direct={!summary.awaitingClaim && summary.role !== 'helper' && !isAdmin(user) && !settings.get(summary.market.id)?.reviewRequired}
              />
            </li>
          ))}
        </ul>
      ) : teamInvites.length > 0 ? null : (
        <GettingStarted />
      )}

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
                      We usually confirm claims within two business days and email you either way.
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
                            Claim again with more detail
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

interface Todo {
  href: string;
  icon: ReactNode;
  title: string;
  detail: string;
  /** Someone is waiting on this one, so it leads the list in amber. */
  urgent?: boolean;
}

/** What is left to do for one market, most pressing first. Empty once it is all set up. */
function todosFor(summary: OrganizerHomeMarket, hasSetup: boolean): Todo[] {
  const { market, pending, lastRejected, photos, awaitingClaim, vendorsWaiting, hasChecklist } = summary;
  const base = `/dashboard/markets/${market.slug}`;
  const todos: Todo[] = [];
  // A helper has nothing to act on here.
  if (summary.role === 'helper') return todos;
  if (vendorsWaiting > 0) {
    todos.push({
      href: `${base}/vendors`,
      icon: <Users />,
      title: vendorsWaiting === 1 ? 'Review 1 vendor application' : `Review ${vendorsWaiting} vendor applications`,
      detail: 'Vendors are waiting to hear from you.',
      urgent: true,
    });
  }
  if (!pending && lastRejected) {
    todos.push({
      href: base,
      icon: <MessageSquareWarning />,
      title: 'Fix the last update and send it again',
      detail: 'It was not approved. The note above says why.',
      urgent: true,
    });
  }
  // The setup list already has this step.
  if (photos.live + photos.waiting === 0 && !hasSetup) {
    todos.push({ href: `${base}#photos`, icon: <Images />, title: 'Add photos', detail: 'Listings with photos get more visits.' });
  }
  if (!awaitingClaim && !hasChecklist) {
    todos.push({
      href: `${base}/vendors?tab=checklist`,
      icon: <ClipboardList />,
      title: 'Take vendor applications',
      detail: 'List the documents you need, then share your apply link.',
    });
  }
  return todos;
}

function MarketCard({ summary, setup, direct }: { summary: OrganizerHomeMarket; setup: SetupState | null; direct: boolean }) {
  const { market, recentVisits, pending, lastApprovedAt, lastRejected, photos, awaitingClaim, role } = summary;
  const helper = role === 'helper';
  const todos = todosFor(summary, Boolean(setup));
  const where = place(market);
  const sections = pending?.sections.map((section) => SECTION_LABELS[section]) ?? [];
  // A rejection only matters until the next update is sent.
  const rejection = pending ? null : lastRejected;

  return (
    <article className="rounded-lg border bg-white dark:bg-zinc-900">
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">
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
          <div className="flex flex-wrap items-center gap-1.5">
            {role && role !== 'owner' ? <RolePill role={role} /> : null}
            {awaitingClaim ? <ConfirmingPill /> : pending && !helper ? <StatusBadge status="pending" /> : <LivePill />}
          </div>
        </div>

        {/* The pill already says Live; the lines below only add what it cannot. */}

        {awaitingClaim ? (
          <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
            <span>
              We are confirming that you run this market, usually within two business days. Edit away: your changes go live as
              soon as we do.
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

      {setup ? (
        <SetupChecklist
          slug={market.slug}
          marketName={market.name}
          applyUrl={absoluteUrl(`/vendor/markets/apply?market=${market.slug}`)}
          steps={setup.steps}
        />
      ) : null}

      {todos.length > 0 ? (
        <section aria-label={`To do for ${market.name}`} className="border-t">
          <h3 className="px-4 pt-3 text-xs font-medium text-zinc-500 sm:px-5 dark:text-zinc-400">To do</h3>
          <ul className="divide-y">
            {todos.map((todo) => (
              <li key={todo.href}>
                <Link
                  href={todo.href}
                  className="flex min-h-14 items-center gap-3 px-4 py-2.5 outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50 sm:px-5 dark:hover:bg-zinc-800/50 dark:focus-visible:bg-zinc-800/50"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-4',
                      todo.urgent
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                        : 'bg-green-50 text-green-800 dark:bg-green-950/50 dark:text-green-300',
                    )}
                  >
                    {todo.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{todo.title}</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">{todo.detail}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <dl className="grid divide-y border-t sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat icon={<Eye />} label="Visitors" value={recentVisits}>
          {recentVisits > 0
            ? `${recentVisits === 1 ? 'person' : 'people'} viewed your page in the last ${VISITS_WINDOW_DAYS} days`
            : `None counted in the last ${VISITS_WINDOW_DAYS} days`}
        </Stat>
        <Stat icon={<Images />} label="Photos" value={photos.live}>
          {photos.waiting > 0
            ? `live, ${photos.waiting} waiting for review`
            : photos.live > 0
              ? photos.live === 1
                ? 'photo on your page'
                : 'photos on your page'
              : 'Add a few so visitors know what to expect'}
        </Stat>
        <Stat icon={<Stamp />} label={direct ? 'Last change' : 'Last approved'} value={lastApprovedAt ? dateFormat.format(lastApprovedAt) : null}>
          {lastApprovedAt ? (direct ? 'Your most recent change went live' : 'Your most recent update went live') : direct ? 'Nothing changed yet' : 'Nothing approved yet'}
        </Stat>
      </dl>

      <div className="grid grid-cols-2 gap-2 border-t p-3 sm:flex sm:justify-end sm:px-5">
        <Link
          href={`/markets/${market.slug}`}
          target="_blank"
          rel="noopener"
          className={cn(buttonVariants({ variant: 'outline' }), 'h-11 sm:h-9')}
          aria-label={`View page for ${market.name} (opens in a new tab)`}
        >
          View page
          <ArrowUpRight aria-hidden="true" />
        </Link>
        <Link
          href={`/dashboard/markets/${market.slug}`}
          className={cn(buttonVariants(), PRIMARY, 'h-11 sm:h-9')}
          aria-label={helper ? `Open ${market.name}` : `Edit listing for ${market.name}`}
        >
          {helper ? <Eye aria-hidden="true" /> : <Pencil aria-hidden="true" />}
          {helper ? 'Open market' : 'Edit listing'}
        </Link>
      </div>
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

/** One figure under a market card. A null value shows the note on its own. */
function Stat({ icon, label, value, children }: { icon: ReactNode; label: string; value: number | string | null; children: ReactNode }) {
  const empty = value === null || value === 0;
  return (
    <div className="px-4 py-3 sm:px-5">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 [&_svg]:size-3.5">
        <span aria-hidden="true" className="flex text-zinc-400 dark:text-zinc-500">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="mt-1">
        {value !== null ? (
          <span className={cn('block text-xl font-semibold tabular-nums', empty && 'text-zinc-400 dark:text-zinc-600')}>
            {typeof value === 'number' ? value.toLocaleString('en-US') : value}
          </span>
        ) : null}
        <span className={cn('block text-xs text-zinc-500 dark:text-zinc-400', value === null && 'mt-1 text-sm')}>{children}</span>
      </dd>
    </div>
  );
}

function GettingStarted() {
  const steps = [
    { title: 'Find your market', body: 'Search for it below and tap your role. That is the whole claim.' },
    { title: 'Start editing', body: 'Fix hours, details and photos right away. Nothing goes live yet.' },
    { title: 'We confirm it is you', body: 'Usually within two business days. Your changes go live the moment we do.' },
  ];
  return (
    <section aria-labelledby="getting-started" className="rounded-lg border bg-white p-5 sm:p-6 dark:bg-zinc-900">
      <h2 id="getting-started" className="text-base font-semibold">
        Run a farmers market? Claim its page.
      </h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        It takes about a minute. Shoppers use the listing to plan their visit, so a current one helps.
      </p>
      <ol className="mt-5 grid gap-4 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3 sm:flex-col sm:gap-2">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-semibold text-green-800 dark:bg-green-900/40 dark:text-green-300"
            >
              {index + 1}
            </span>
            <div>
              <h3 className="text-sm font-medium">{step.title}</h3>
              <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-6 border-t pt-5">
        <ClaimSearch />
      </div>
    </section>
  );
}
