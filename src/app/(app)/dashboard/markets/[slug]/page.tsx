import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowUpRight, Clock, MessageSquareWarning, ShieldCheck } from 'lucide-react';
import {
  MAX_PHOTOS_PER_MARKET,
  MAX_PHOTO_BYTES,
  PHOTO_CONTENT_TYPES,
  SELF_PUBLISHED_NOTE,
  canManageMarket,
  canEditMarket,
  editorValuesFor,
  getPublishedMarket,
  pendingChangeFor,
  photoPathPrefix,
  photosFor,
  publishesDirectly,
  recentChangesFor,
  requireOrganizer,
} from '@/lib/organizer';
import { SECTION_LABELS, changedSections, listingEditsSchema, mergeListingEdits } from '@/lib/listingEdits';
import { Panel } from '@/components/admin/bits';
import { marketQuestions } from '@/lib/marketOnboarding';
import { ListingEditor } from '@/components/organizer/editor/ListingEditor';
import { PhotoManager, type EditorPhoto } from '@/components/organizer/editor/PhotoManager';
import { BadgeSnippet } from '@/components/organizer/editor/BadgeSnippet';
import { StatusBadge } from '@/components/organizer/dashboard/StatusBadge';
import { MarketHomeLinks } from '@/components/organizer/dashboard/MarketHomeLinks';
import { marketUpdatesFor } from '@/lib/marketUpdates';
import { cachedOrganizerOverview } from '../../_lib/overview';
import { approvedVendorsFor } from '@/lib/marketHelperView';
import { HelperMarketHome } from '@/components/organizer/dashboard/HelperMarketHome';
import { RolePill } from '@/components/organizer/team/RolePill';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your market',
  robots: { index: false, follow: false },
};

const formatDate = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

export default async function EditMarketPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ setup?: string }>;
}) {
  const [{ slug }, { setup }] = await Promise.all([params, searchParams]);
  const user = await requireOrganizer(`/dashboard/markets/${slug}${setup === '1' ? '?setup=1' : ''}`);
  // The layout already read the overview for this request, so the role and
  // the vendor count come from it instead of more round trips.
  const [market, overview] = await Promise.all([getPublishedMarket(slug), cachedOrganizerOverview(user)]);
  if (!market) notFound();
  const mine = overview.find((summary) => summary.market.id === market.id);
  // An admin can open any market without managing it.
  if (!mine && !(await canEditMarket(user, market.id))) notFound();

  // A helper looks but does not edit: the facts for market day, and no editor.
  if (mine?.role === 'helper') {
    const [listing, vendors] = await Promise.all([editorValuesFor(market), approvedVendorsFor(user, market.id)]);
    const where = [market.city, market.state].filter(Boolean).join(', ');
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{market.name}</h1>
            <RolePill role="helper" />
          </div>
          {where ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{where}</p> : null}
        </header>
        <HelperMarketHome slug={market.slug} listing={listing} vendors={vendors ?? []} />
      </div>
    );
  }
  // Not a manager yet: the claim is still being checked.
  const awaitingClaim = mine ? mine.awaitingClaim : !(await canManageMarket(user, market.id));

  const [published, pending, recent, photoRows, updates, direct] = await Promise.all([
    editorValuesFor(market),
    pendingChangeFor(user.id, market.id),
    recentChangesFor(market.id),
    photosFor(market.id),
    // Updates and vendors are for confirmed managers only.
    awaitingClaim ? Promise.resolve(null) : marketUpdatesFor(user, market),
    // Once the claim is approved the team publishes on its own, unless an admin put the market back under review.
    awaitingClaim ? Promise.resolve(false) : publishesDirectly(user, market.id),
  ]);

  // Organizers pick up where they left off: what they sent, over what is live.
  const pendingEdits = pending ? listingEditsSchema.safeParse(pending.changes) : null;
  const initialValues = pendingEdits?.success ? mergeListingEdits(published, pendingEdits.data) : published;

  // `pending` is this account's own waiting update (the editor picks up from it).
  // A market can have more than one manager, so the home card, the sidebar dot
  // and the Listing tile follow any manager's waiting update; say whose it is.
  const anyPending = mine?.pending ?? (pending ? { createdAt: pending.createdAt } : null);
  const othersPending = anyPending && !pending ? anyPending : null;

  const latest = recent[0];
  const rejection = latest?.status === 'rejected' ? latest : null;
  const history = recent.filter((row) => row.status !== 'pending').slice(0, 3);

  const photos: EditorPhoto[] = photoRows
    .filter((row): row is typeof row & { status: 'pending' | 'approved' } => row.status === 'pending' || row.status === 'approved')
    // Live photos stay hands-off until the claim is confirmed; claimants see their own uploads.
    .filter((row) => !awaitingClaim || row.uploadedBy === user.id)
    .map((row) => ({
      id: row.id,
      url: row.blobUrl,
      width: row.width,
      height: row.height,
      alt: row.alt,
      caption: row.caption,
      status: row.status,
    }));

  const place = [market.city, market.state].filter(Boolean).join(', ');

  return (
    <div className="mx-auto max-w-6xl space-y-6 has-[#quick-details]:max-w-2xl [&:has(#quick-details)>nav]:hidden">
      <header className="space-y-1">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{market.name}</h1>
            {place ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{place}</p> : null}
          </div>
          <a
            href={`/markets/${market.slug}`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 text-sm font-medium text-green-700 hover:underline dark:text-green-400"
          >
            View public page
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        </div>
        {awaitingClaim || !anyPending ? null : (
          <p className="flex items-start gap-1.5 pt-1 text-sm text-amber-900 dark:text-amber-200">
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {othersPending
              ? `An update from someone else on the team is waiting for review, sent ${formatDate(othersPending.createdAt)}.`
              : direct
                ? `A name, address or special date change is waiting for a quick check, sent ${formatDate((pending ?? anyPending).createdAt)}.`
                : `Your last update is waiting for review, sent ${formatDate((pending ?? anyPending).createdAt)}.`}
          </p>
        )}
      </header>

      {awaitingClaim ? (
        <div className="flex gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-950 dark:border-green-900/60 dark:bg-green-950/30 dark:text-green-100">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-green-700 dark:text-green-400" />
          <div>
            <p className="font-semibold">Claim received</p>
            <p className="mt-1 text-green-900/80 dark:text-green-200/80">
              Changes go live on approval. Expect an email within two business days.
            </p>
          </div>
        </div>
      ) : null}

      {awaitingClaim ? null : (
        <MarketHomeLinks
          slug={market.slug}
          liveUpdates={updates?.filter((row) => row.state === 'live').length ?? 0}
          scheduledUpdates={updates?.filter((row) => row.state === 'scheduled').length ?? 0}
          vendorsWaiting={mine?.vendorsWaiting ?? 0}
        />
      )}

      {rejection ? (
        <div className="flex gap-3 rounded-lg border bg-white p-4 text-sm dark:bg-zinc-900">
          <MessageSquareWarning aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-zinc-500" />
          <div>
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              The last update was not approved
              {rejection.reviewedAt ? <span className="font-normal text-zinc-500"> on {formatDate(rejection.reviewedAt)}</span> : null}
            </p>
            {rejection.reviewNote ? (
              <p className="mt-1 whitespace-pre-line text-zinc-700 dark:text-zinc-300">{rejection.reviewNote}</p>
            ) : (
              <p className="mt-1 text-zinc-600 dark:text-zinc-400">Check the details below and send it again.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:has-[#quick-details]:grid-cols-1 [&:has(#quick-details)>aside]:hidden">
        <section id="listing" aria-label="Listing" className="min-w-0 scroll-mt-4">
          {awaitingClaim ? null : (
            <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
              {direct
                ? 'Changes go live immediately except names, addresses and special dates.'
                : 'We’ll email you after review, usually within two business days.'}
            </p>
          )}
          <ListingEditor
            slug={market.slug}
            initialValues={initialValues}
            questions={setup === '1' ? marketQuestions(initialValues, market) : undefined}
            hasPending={Boolean(pending)}
            mode={awaitingClaim ? 'claimant' : direct ? 'publisher' : 'organizer'}
            place={{ city: market.city, state: market.state }}
            photos={
              <PhotoManager
                slug={market.slug}
                photos={photos}
                pathPrefix={photoPathPrefix(market.id)}
                maxPhotos={MAX_PHOTOS_PER_MARKET}
                maxBytes={MAX_PHOTO_BYTES}
                contentTypes={PHOTO_CONTENT_TYPES}
                description={direct ? 'Real photos of your market help visitors picture the day. New photos go live right away.' : undefined}
              />
            }
          />
        </section>

        <aside aria-label="More for this market" className="flex min-w-0 flex-col gap-6">
          <Panel title={direct ? 'Recent changes' : 'Review history'}>
            {history.length === 0 ? (
              <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">{direct ? 'Your published changes show up here.' : 'Listing updates show up here once we review them.'}</p>
            ) : (
              <ul className="divide-y">
                {history.map((row) => {
                  const parsed = listingEditsSchema.safeParse(row.changes);
                  const sections = parsed.success ? changedSections(parsed.data).map((section) => SECTION_LABELS[section]) : [];
                  return (
                    <li key={row.id} className="flex flex-col gap-1.5 px-4 py-2.5 text-sm">
                      <p className="min-w-0">{sections.length ? sections.join(', ') : 'Listing update'}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {row.reviewNote === SELF_PUBLISHED_NOTE ? 'Published' : 'Sent'} {formatDate(row.createdAt)}
                        </span>
                        {row.reviewNote === SELF_PUBLISHED_NOTE ? null : <StatusBadge status={row.status === 'approved' ? 'approved' : 'rejected'} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          {awaitingClaim ? null : <BadgeSnippet slug={market.slug} marketName={market.name} />}
        </aside>
      </div>
    </div>
  );
}
