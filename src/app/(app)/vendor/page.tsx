import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowUpRight, ChevronDown, ChevronRight, Mail } from 'lucide-react';
import { VendorMarketDays } from '@/components/stalls/VendorMarketDays';
import { discoveryApplications, discoveryOrigin } from './_lib/discovery';
import { MarketPicker } from '@/components/vendor/MarketPicker';
import { applySeason, seasonsForMarkets } from '@/lib/seasonsData';
import { vendorMarketDays } from '@/lib/stalls';
import { applicationHref, listedNow, missingCategory, missingQuestions, nextVisits } from '@/lib/vendorDashboard';
import { StartForm, type StartMarket } from '@/components/vendor/StartForm';
import { SuggestedList } from '@/components/vendor/SuggestedMarkets';
import { getPublishedMarket, isAdmin, requireOrganizer } from '@/lib/organizer';
import { getApplicationDrafts, getChecklist, marketsWithOrganizers, vendorPreview } from '@/lib/vendors';
import { VendorPreviewPicker } from '@/components/admin/VendorPreviewPicker';
import { MAX_START_MARKETS } from '@/lib/vendorProfile';
import type { VendorApplicationView, VendorOverview } from '@/lib/vendors';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { Callout, LINK, NoteFrom, plural, PRIMARY_COLOR } from '@/components/vendor/bits';
import { vendorNeeds } from '@/lib/compliance';
import { cachedVendorOverview, needsAction, needsDocument, vendorUnread } from './_lib/overview';
import { vendorSalesDesk } from './sales/_lib/desk';
import { formatMarketDay } from '@/lib/offeringDays';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor',
  robots: { index: false, follow: false },
};

function marketStatus(application: VendorApplicationView) {
  const { status, waitlist } = application;
  if (status === 'approved') return 'Approved';
  if (status === 'waitlisted') return waitlist ? `Waitlist · ${waitlist.place} of ${waitlist.of}` : 'Waitlisted';
  if (status === 'denied') return 'Declined';
  if (application.decider === 'organizer') return 'With the organizer';
  return application.waitingOnProfile ? 'Public profile in review' : 'Under review';
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/**
 * Markets picked on the start screen that did not get an application (the
 * start form sends the slugs that failed along when it lands here), as names.
 */
async function skippedMarkets(raw: string | string[] | undefined, overview: VendorOverview): Promise<(StartMarket & { seasonId?: string })[]> {
  if (typeof raw !== 'string' || !raw) return [];
  const slugs = [...new Set(raw.toLowerCase().split(','))].filter((slug) => /^[a-z0-9-]{1,200}$/.test(slug)).slice(0, MAX_START_MARKETS);
  const applied = new Set(
    overview.applications.flatMap((application) => (application.market && application.status !== 'withdrawn' ? [application.market.id] : [])),
  );
  const markets = await Promise.all(slugs.map(async (slug) => ({ slug, market: await getPublishedMarket(slug) })));
  // Only real markets are named, so a made-up link cannot put its own words on the page.
  const seasons = await seasonsForMarkets(markets.flatMap(({ market }) => (market ? [market.id] : [])));
  return markets.flatMap(({ market }) => {
    if (!market) return [];
    const group = seasons.get(market.id);
    const target = group ? applySeason(group) : null;
    const seasonId = target?.offer && target.id ? target.id : undefined;
    if (
      seasonId
        ? overview.applications.some((application) => application.season?.id === seasonId && application.status !== 'withdrawn')
        : applied.has(market.id)
    )
      return [];
    return [{ slug: market.slug, name: market.name, seasonId }];
  });
}

/** A market named in the link that brought the vendor here, if it takes applications. */
async function linkedMarket(raw: string | string[] | undefined): Promise<StartMarket | null> {
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null;
  const market = await getPublishedMarket(slug);
  if (!market) return null;
  const checklist = await getChecklist(market.id);
  if (!checklist.settings.accepting) return null;
  const managed = await marketsWithOrganizers([market.id]);
  return {
    slug: market.slug,
    name: market.name,
    city: market.city || undefined,
    state: market.state || undefined,
    directoryOnly: !managed.has(market.id),
  };
}

export default async function VendorHomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const fromMarket = typeof params.market === 'string' && /^[a-z0-9-]{1,200}$/.test(params.market) ? params.market : null;
  const fromSeason =
    typeof params.season === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(params.season) ? params.season : null;
  if (params.season !== undefined && (!fromMarket || !fromSeason)) notFound();
  const query = fromMarket ? `?market=${fromMarket}${fromSeason ? `&season=${fromSeason}` : ''}` : '';
  const user = await requireOrganizer(`/vendor${query}`);
  const [overview, preview] = await Promise.all([cachedVendorOverview(user), vendorPreview(user)]);
  const name = preview ? '' : firstName(user.name);
  // Admins outside a preview get a picker, like the organizer preview on /dashboard.
  const picker = isAdmin(user) && !preview ? <VendorPreviewPicker /> : null;
  const business = overview.live?.name || overview.draft.name;

  // Never sent a profile: the whole start is one screen.
  if (overview.state === 'none' || overview.state === 'draft') {
    const applied = overview.applications.flatMap((application) =>
      application.market && application.status !== 'withdrawn' ? [application.market.slug] : [],
    );
    const linked = await linkedMarket(params.market);
    const initialMarkets = linked && !fromSeason && !applied.includes(linked.slug) ? [linked] : [];
    if (fromSeason && !linked) redirect(`/vendor/markets/apply${query}`);
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {picker}
        <h1 className="sr-only">{overview.state === 'draft' ? 'Finish your profile' : 'Your vendor profile'}</h1>
        <StartForm
          resume={fromSeason && linked ? { name: linked.name, slug: linked.slug, href: `/vendor/markets/apply${query}` } : null}
          initial={overview.draft}
          initialMarkets={initialMarkets}
          appliedSlugs={applied}
        />
      </div>
    );
  }

  if (fromSeason) redirect(`/vendor/markets/apply${query}`);
  const listed = overview.applications.some(listedNow);
  const markets = overview.applications.filter((a) => a.market && !a.past && a.status !== 'withdrawn');
  const [origin, drafts, needs, desk, sales, unread, skipped] = await Promise.all([
    markets.length ? undefined : discoveryOrigin(overview),
    markets.length ? [] : getApplicationDrafts(user),
    vendorNeeds(user),
    listed ? vendorMarketDays(user) : null,
    listed ? vendorSalesDesk(user) : null,
    vendorUnread(user),
    skippedMarkets(params.picked, overview),
  ]);
  const visits = nextVisits(desk?.markets ?? []);
  const expired = overview.documents.filter((document) => document.expired).length;
  const reminders = sales?.markets.filter((entry) => entry.open && entry.askDay) ?? [];
  const pending = overview.state === 'pending' && !overview.marketOnly;
  const tasks = markets.filter((a) => needsAction(a) || needs.markets.some((group) => group.applicationId === a.id && group.items.length));
  const scheduled = new Set(visits.map(entry => entry.market.id));
  const otherMarkets = markets.filter(a => !tasks.includes(a) && !(a.status === 'approved' && a.market && scheduled.has(a.market.id)));
  const hasTasks = tasks.length + reminders.length + unread + skipped.length + expired > 0;
  const secondary = buttonVariants({ variant: 'outline' });
  const action =
    'flex min-h-11 items-center justify-between gap-2 py-2 text-sm font-medium wrap-anywhere text-green-800 hover:underline dark:text-green-300';

  return (
    <div className="mx-auto max-w-2xl space-y-7">
      {picker}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight wrap-anywhere">{business || name || 'Welcome back'}</h1>
          {(overview.marketOnly || pending) && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {overview.marketOnly ? 'Private profile' : overview.live ? 'Public page edits in review' : 'Public page in review'}
            </p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              Profile <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11">
            <DropdownMenuItem asChild>
              <Link href="/vendor/profile">{overview.marketOnly ? 'Create a public page' : 'Edit profile'}</Link>
            </DropdownMenuItem>
            {overview.publicPath && (
              <DropdownMenuItem asChild>
                <Link href={overview.publicPath} target="_blank">
                  View page <ArrowUpRight aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </Link>
              </DropdownMenuItem>
            )}
            {!overview.marketOnly && !overview.draft.photos.length && (
              <DropdownMenuItem asChild>
                <Link href="/vendor/profile#photos">Add photos</Link>
              </DropdownMenuItem>
            )}
            {!overview.marketOnly && !overview.draft.description && (
              <DropdownMenuItem asChild>
                <Link href="/vendor/profile#about">Add a description</Link>
              </DropdownMenuItem>
            )}
            {overview.publicPath && (
              <DropdownMenuItem asChild>
                <Link href="/vendor/footprint">Get QR code</Link>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {overview.suspended && (
        <Callout tone="problem" title="Your public page is hidden">
          Reply to our email if you think this is a mistake.
        </Callout>
      )}
      {overview.state === 'rejected' && (
        <Callout tone="problem" title="Your profile needs changes">
          {overview.reviewNote && <NoteFrom who="Reviewer">{overview.reviewNote}</NoteFrom>}
          <Link href="/vendor/profile" className={LINK}>
            Update and resubmit
          </Link>
        </Callout>
      )}

      {overview.suggestedMarkets.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">From your invitation</h2>
          <SuggestedList markets={overview.suggestedMarkets} />
        </section>
      )}

      {hasTasks && (
        <section aria-label="To do">
          <h2 className="pb-2 text-lg font-semibold">To do</h2>
          <ul className="divide-y border-y">
            {skipped.map((market) => (
              <li key={market.slug}>
                <Link
                  className={action}
                  href={`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}${market.seasonId ? `&season=${market.seasonId}` : ''}`}
                >
                  {market.seasonId ? 'Complete application' : 'Retry application'} · {market.name}
                  <ChevronRight className="size-4 shrink-0" />
                </Link>
              </li>
            ))}
            {tasks.map((a) => {
              const count = missingQuestions(a);
              const items = needs.markets.find((group) => group.applicationId === a.id)?.items ?? [];
              return (
                <li key={a.id} className="pt-3">
                  <h3 className="font-medium">{a.market?.name}</h3>
                  {a.season && <p className="text-sm text-zinc-600 dark:text-zinc-400">{a.season.name}</p>}
                  {count > 0 && (
                    <Link className={cn(buttonVariants(), PRIMARY_COLOR, 'my-3 w-full sm:w-auto')} href={applicationHref(a) + '#questions'}>
                      Answer {plural(count, 'required question', 'required questions')}
                      <ChevronRight className="size-4" />
                    </Link>
                  )}
                  {missingCategory(a) && (
                    <Link className={action} href={applicationHref(a) + '#category'}>
                      Choose your main product
                      <ChevronRight className="size-4" />
                    </Link>
                  )}
                  {(items.length > 0 || needsDocument(a)) && (
                    <Link className={action} href={items.length ? '/vendor/documents' : applicationHref(a) + '#documents'}>
                      {items.length ? `Review documents · ${items.map((item) => item.label).join(', ')}` : 'Check documents'}
                      <ChevronRight className="size-4 shrink-0" />
                    </Link>
                  )}
                </li>
              );
            })}
            {expired > 0 && (
              <li>
                <Link className={action} href="/vendor/documents">
                  {plural(expired, 'expired document', 'expired documents')}
                  <ChevronRight className="size-4 shrink-0" />
                </Link>
              </li>
            )}
            {unread > 0 && (
              <li>
                <Link href="/vendor/messages" className={action}>
                  <Mail className="size-4" />
                  {plural(unread, 'new message', 'new messages')}
                  <ChevronRight className="ml-auto size-4" />
                </Link>
              </li>
            )}
            {reminders.map((entry) => (
              <li key={entry.market.id}>
                <Link className={action} href={`/vendor/sales?market=${entry.market.slug}&day=${entry.askDay}`}>
                  Add sales for {formatMarketDay(entry.askDay!)} · {entry.market.name}
                  <ChevronRight className="size-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {listed && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <h2 className="text-lg font-semibold">Next market days</h2>
            <Link href="/vendor/market-days" className={secondary}>
              All dates
            </Link>
          </div>
          {visits.map((entry) => (
            <VendorMarketDays key={entry.market.id} entry={entry} vendorName={desk!.vendorName} />
          ))}
          {!visits.length && <p className="text-sm text-zinc-600 dark:text-zinc-400">No upcoming dates on your schedule.</p>}
        </section>
      )}

      {markets.length > 0 ? (
        <section aria-label="My markets" className="empty:hidden">
          {overview.applications.some(a => a.reapply) && (
            <Link href="/vendor/markets?tab=applications" className={action}>
              New season available <ChevronRight aria-hidden className="size-4" />
            </Link>
          )}
          {otherMarkets.length ? (
            <ul className="divide-y border-y">
              {otherMarkets.map((a) => (
                <li key={a.id}>
                  <Link href={applicationHref(a)} className="flex items-center gap-3 py-3 hover:underline">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{a.market?.name}</p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {a.season && `${a.season.name} · `}
                        {marketStatus(a)}
                      </p>
                    </div>
                    <ChevronRight className="size-4 text-zinc-500" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Find nearby markets</h2>
          <MarketPicker
            hideLabel
            compact
            origin={origin}
            categories={overview.live?.products ?? overview.draft.products}
            applications={discoveryApplications(overview)}
            privateOnly={overview.marketOnly}
            drafts={drafts.map((draft) => draft.seasonId)}
          />
        </section>
      )}
    </div>
  );
}
