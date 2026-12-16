import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight, Mail, Plus } from 'lucide-react';
import { VendorMarketDays } from '@/components/stalls/VendorMarketDays';
import { MarketPicker } from '@/components/vendor/MarketPicker';
import { vendorMarketDays } from '@/lib/stalls';
import { applicationHref, listedNow, missingCategory, missingQuestions, nextVisits } from '@/lib/vendorDashboard';
import { StartForm, type StartMarket } from '@/components/vendor/StartForm';
import { SuggestedList } from '@/components/vendor/SuggestedMarkets';
import { getPublishedMarket, isAdmin, requireOrganizer } from '@/lib/organizer';
import { adminVendors, getChecklist, vendorPreview } from '@/lib/vendors';
import { VendorPreviewPicker } from '@/components/admin/VendorPreviewPicker';
import { MAX_START_MARKETS } from '@/lib/vendorProfile';
import type { VendorApplicationView, VendorOverview } from '@/lib/vendors';
import { Callout, LINK, NoteFrom, plural } from '@/components/vendor/bits';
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
  if (status === 'approved') return listedNow(application) ? 'Listed' : 'Approved';
  if (status === 'waitlisted') return waitlist ? `Waitlist · ${waitlist.place} of ${waitlist.of}` : 'Waitlisted';
  if (status === 'denied') return 'Declined';
  return application.waitingOnProfile ? 'Awaiting profile approval' : 'Under review';
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/**
 * Markets picked on the start screen that did not get an application (the
 * start form sends the slugs that failed along when it lands here), as names.
 */
async function skippedMarkets(raw: string | string[] | undefined, overview: VendorOverview): Promise<StartMarket[]> {
  if (typeof raw !== 'string' || !raw) return [];
  const slugs = [...new Set(raw.toLowerCase().split(','))].filter((slug) => /^[a-z0-9-]{1,200}$/.test(slug)).slice(0, MAX_START_MARKETS);
  const applied = new Set(
    overview.applications.flatMap((application) => (application.market && application.status !== 'withdrawn' ? [application.market.id] : [])),
  );
  const markets = await Promise.all(slugs.map(async (slug) => ({ slug, market: await getPublishedMarket(slug) })));
  // Only real markets are named, so a made-up link cannot put its own words on the page.
  return markets.flatMap(({ market }) => (market && !applied.has(market.id) ? [{ slug: market.slug, name: market.name }] : []));
}

/** A market named in the link that brought the vendor here, if it takes applications. */
async function linkedMarket(raw: string | string[] | undefined): Promise<StartMarket | null> {
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null;
  const market = await getPublishedMarket(slug);
  if (!market) return null;
  const checklist = await getChecklist(market.id);
  if (!checklist.settings.accepting) return null;
  return { slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined };
}

export default async function VendorHomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const fromMarket = typeof params.market === 'string' && /^[a-z0-9-]{1,200}$/.test(params.market) ? params.market : null;
  const user = await requireOrganizer(fromMarket ? `/vendor?market=${fromMarket}` : '/vendor');
  const [overview, preview] = await Promise.all([cachedVendorOverview(user), vendorPreview(user)]);
  const name = preview ? '' : firstName(user.name);
  // Admins outside a preview get a picker, like the organizer preview on /dashboard.
  const picker = isAdmin(user) && !preview ? <VendorPreviewPicker vendors={await adminVendors()} /> : null;
  const business = overview.live?.name || overview.draft.name;

  // Never sent a profile: the whole start is one screen.
  if (overview.state === 'none' || overview.state === 'draft') {
    const applied = overview.applications.flatMap((application) =>
      application.market && application.status !== 'withdrawn' ? [application.market.slug] : [],
    );
    const linked = await linkedMarket(params.market);
    const initialMarkets = linked && !applied.includes(linked.slug) ? [linked] : [];
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {picker}
        <h1 className="text-2xl font-semibold tracking-tight">{overview.state === 'draft' ? 'Finish your profile' : 'Your vendor profile'}</h1>
        <StartForm
          initialName={overview.draft.name}
          initialProducts={overview.draft.products}
          initialMarkets={initialMarkets}
          appliedSlugs={applied}
        />
      </div>
    );
  }

  const listed = overview.applications.some(listedNow);
  const [needs, desk, sales, unread, skipped] = await Promise.all([
    vendorNeeds(user),
    listed ? vendorMarketDays(user) : null,
    listed ? vendorSalesDesk(user) : null,
    vendorUnread(user),
    skippedMarkets(params.picked, overview),
  ]);
  const visits = nextVisits(desk?.markets ?? []);
  const expired = overview.documents.filter((document) => document.expired).length;
  const markets = overview.applications.filter((a) => a.market && !a.past && a.status !== 'withdrawn');
  const reminders = sales?.markets.filter((entry) => entry.open && entry.askDay) ?? [];
  const pending = overview.state === 'pending';
  const tasks = markets.filter((a) => needsAction(a) || needs.markets.some((group) => group.applicationId === a.id && group.items.length));
  const otherMarkets = markets.filter((a) => !tasks.includes(a));
  const tasksOnly = !otherMarkets.length && markets.length > 0;
  const hasTasks = tasks.length + reminders.length + unread + skipped.length > 0;
  const action = 'flex min-h-12 items-center justify-between gap-3 py-2 text-sm font-medium text-green-800 hover:underline dark:text-green-300';

  return (
    <div className="mx-auto max-w-2xl space-y-7">
      {picker}
      <header>
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{business || name || 'Welcome back'}</h1>
        <div className="flex flex-wrap items-center gap-x-5 text-sm">
          {pending && <p className="text-zinc-600 dark:text-zinc-400">{overview.live ? 'Edits in review' : 'Profile in review'}</p>}
          <Link className={`${LINK} inline-flex min-h-11 items-center`} href="/vendor/profile">
            Edit profile
          </Link>
          {overview.publicPath && (
            <Link className={`${LINK} inline-flex min-h-11 items-center gap-1`} href={overview.publicPath} target="_blank">
              View page <ArrowUpRight className="size-4" />
            </Link>
          )}
        </div>
        {pending && !overview.live && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">We’ll email you after review, usually within two business days.</p>
        )}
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
                <Link className={action} href={`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}`}>
                  Application not sent · Retry {market.name}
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
                    <Link className="my-3 flex min-h-11 items-center justify-between gap-2 rounded-md bg-green-700 px-3 text-sm font-medium text-white hover:bg-green-800" href={applicationHref(a) + '#questions'}>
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
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 className="text-lg font-semibold">Next market days</h2>
            <Link href="/vendor/market-days" className={LINK}>
              All dates
            </Link>
          </div>
          {visits.map((entry) => (
            <VendorMarketDays key={entry.market.id} entry={entry} vendorName={desk!.vendorName} />
          ))}
          {!visits.length && <p className="text-sm text-zinc-600 dark:text-zinc-400">No upcoming dates on your schedule.</p>}
          <div className="flex flex-wrap gap-x-6 border-t">
            <Link className={action} href="/vendor/offerings">
              Update this week’s products
            </Link>
            {sales?.markets.some((entry) => entry.open) && (
              <Link className={action} href="/vendor/sales">
                Report sales
              </Link>
            )}
          </div>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between gap-2">
          {tasksOnly ? <Link href="/vendor/markets" className={action}>Manage applications</Link> :
            <h2 className="text-lg font-semibold">{otherMarkets.length ? 'My markets' : 'Find a market'}</h2>}
          {markets.length > 0 && (
            <Link href="/vendor/markets#apply" className={action}>
              <Plus className="size-4" /> Apply
            </Link>
          )}
        </div>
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
        ) : markets.length === 0 ? (
          <div className="mt-2">
            <MarketPicker hideLabel />
          </div>
        ) : null}
        {!tasksOnly && overview.applications.length > 0 && (
          <Link href="/vendor/markets" className={action}>
            Manage applications{overview.applications.some((a) => a.reapply) ? ' · New season available' : ''}
          </Link>
        )}
      </section>
      <div className="flex flex-wrap gap-x-6 border-t empty:hidden">
        {!overview.draft.photos.length && (
          <Link className={action} href="/vendor/profile#photos">
            Add photos
          </Link>
        )}
        {!overview.draft.description && (
          <Link className={action} href="/vendor/profile#about">
            Add a description
          </Link>
        )}
        {overview.publicPath && (
          <Link className={action} href="/vendor/footprint">
            Get QR code
          </Link>
        )}
        {overview.documents.length > 0 && (
          <Link className={action} href="/vendor/documents">
            My documents{expired > 0 && ` · ${expired} expired`}
          </Link>
        )}
      </div>
    </div>
  );
}
