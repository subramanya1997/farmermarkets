import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Inbox, ShieldAlert, ShieldCheck } from 'lucide-react';
import { emailDomainHint, getMarketsByIds, requireAdmin, type reviewQueue } from '@/lib/organizer';
import { LISTING_SECTIONS, SECTION_LABELS } from '@/lib/listingEdits';
import type { FarmerMarket } from '@/app/api/markets/data';
import { Muted, Panel, TimeAgo } from '@/components/admin/bits';
import { DoneNotice } from '@/components/admin/DoneNotice';
import { PhotoReviewCard } from '@/components/admin/PhotoReviewCard';
import { LegacyHandledButton } from '@/components/admin/LegacyHandledButton';
import { formatTimestamp, placeLabel, roleLabel, timeAgo } from '@/components/admin/format';
import { cachedReviewQueue, cachedVendorQueue } from '../_lib/queue';
import { describeBotAction } from '@/lib/botActions';
import { BotRequestDecision } from '@/components/admin/BotRequestDecision';
import { ApprovePhotosButton } from '@/components/admin/ApprovePhotosButton';
import { ClaimQuickDecision } from '@/components/admin/ClaimQuickDecision';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Review queue',
  robots: { index: false, follow: false },
};

type Queue = Awaited<ReturnType<typeof reviewQueue>>;
type VendorQueue = Awaited<ReturnType<typeof cachedVendorQueue>>;

export default async function AdminQueuePage({ searchParams }: { searchParams: Promise<{ done?: string | string[] }> }) {
  await requireAdmin();
  const [{ done }, queue, vendorQueue] = await Promise.all([searchParams, cachedReviewQueue(), cachedVendorQueue()]);

  const legacyIds = queue.legacyClaims.map((row) => row.marketId).filter((id): id is string => Boolean(id));
  const legacyMarkets = new Map((await getMarketsByIds(legacyIds)).map((market) => [market.id, market]));

  const counts = [
    { id: 'claims', label: 'Claims', count: queue.claims.length },
    { id: 'updates', label: 'Listing updates', count: queue.changes.length },
    { id: 'photos', label: 'Photos', count: queue.photos.length },
    { id: 'bot', label: 'Bot requests', count: queue.botRequests.length },
    { id: 'older', label: 'Older contact-form claims', count: queue.legacyClaims.length },
    { id: 'vendor-profiles', label: 'Vendor profiles', count: vendorQueue.profiles.length },
    { id: 'vendor-applications', label: 'Vendor applications', count: vendorQueue.applications.length },
  ];
  const waiting = counts.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <h1 className="sr-only">Review queue</h1>
      {waiting > 0 ? <p className="text-sm text-zinc-600 dark:text-zinc-400">Oldest first. Approving publishes right away.</p> : null}

      <DoneNotice done={done} />

      {waiting > 0 ? (
        <nav aria-label="Jump to a section" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
          {counts
            .filter((item) => item.count > 0)
            .map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border bg-white px-4 text-sm font-medium hover:bg-zinc-50 sm:h-9 dark:bg-zinc-900 dark:hover:bg-zinc-800/60"
              >
                {item.label}
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 tabular-nums dark:bg-amber-900/40 dark:text-amber-200">
                  {item.count}
                </span>
              </a>
            ))}
        </nav>
      ) : null}

      {waiting === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-white px-6 py-14 text-center dark:bg-zinc-900">
          <Inbox className="size-8 text-zinc-400" aria-hidden="true" />
          <p className="font-medium">Nothing is waiting for review</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">New claims, listing updates, photos, bot requests and vendor reviews show up here.</p>
        </div>
      ) : (
        <>
          {/* Only the kinds with something waiting, so the first screen is work. */}
          {queue.claims.length > 0 ? <ClaimsSection queue={queue} /> : null}
          {queue.changes.length > 0 ? <ChangesSection queue={queue} /> : null}
          {queue.photos.length > 0 ? <PhotosSection queue={queue} /> : null}
          {queue.botRequests.length > 0 ? <BotRequestsSection queue={queue} /> : null}
          {queue.legacyClaims.length > 0 ? <LegacySection rows={queue.legacyClaims} markets={legacyMarkets} /> : null}
          {vendorQueue.profiles.length > 0 ? <VendorProfilesSection queue={vendorQueue} /> : null}
          {vendorQueue.applications.length > 0 ? <VendorApplicationsSection queue={vendorQueue} /> : null}
        </>
      )}
    </div>
  );
}

function MarketCell({ market, fallbackId }: { market?: FarmerMarket; fallbackId: string }) {
  if (!market) {
    return (
      <div className="min-w-0">
        <div className="font-medium">Unknown market</div>
        <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{fallbackId}</div>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <Link href={`/markets/${market.slug}`} className="block truncate font-medium hover:underline">
        {market.name}
      </Link>
      <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{placeLabel(market) || 'No city on file'}</div>
    </div>
  );
}

function PersonCell({ name, email }: { name: string; email: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate">{name || 'No name'}</div>
      <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{email}</div>
    </div>
  );
}

function Row({ children, href }: { children: ReactNode; href: string }) {
  return (
    <li className="grid items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_6.5rem_auto]">
      {children}
      <Link
        href={href}
        className="inline-flex min-h-11 items-center gap-1 justify-self-start text-sm font-medium text-green-700 hover:underline md:min-h-0 md:justify-self-end dark:text-green-400"
      >
        Review
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Edits and photos sent by someone whose claim is still waiting: approving the claim publishes them. */
function claimWork(queue: Queue, userId: string, marketId: string): string[] {
  const edits = queue.changes.filter(({ change }) => change.userId === userId && change.marketId === marketId).length;
  const photos = queue.photos.filter((photo) => photo.uploadedBy === userId && photo.marketId === marketId).length;
  return [edits ? (edits === 1 ? 'an update' : `${edits} updates`) : '', photos ? (photos === 1 ? 'a photo' : `${photos} photos`) : ''].filter(Boolean);
}

function ClaimsSection({ queue }: { queue: Queue }) {
  return (
    <Panel id="claims" title={`Claims (${queue.claims.length})`}>
      <ul className="divide-y">
        {queue.claims.map(({ claim, user }) => {
          const market = queue.markets.get(claim.marketId);
          const work = claimWork(queue, claim.userId, claim.marketId);
          const matches = market ? emailDomainHint(user.email, market).includes(' matches ') : false;
          return (
            <li
              key={claim.id}
              className="grid items-center gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_6.5rem_auto]"
            >
              <MarketCell market={market} fallbackId={claim.marketId} />
              <PersonCell name={user.name} email={user.email} />
              <div className="min-w-0 space-y-0.5 text-zinc-700 dark:text-zinc-300">
                <div>
                  {roleLabel(claim.role)}
                  {claim.evidenceUrl ? <Muted>, proof link</Muted> : null}
                </div>
                {market ? (
                  <div
                    className={`flex items-center gap-1 text-xs ${matches ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400'}`}
                  >
                    {matches ? <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" /> : <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />}
                    {matches ? 'Email matches the website' : 'Email does not match the website'}
                  </div>
                ) : null}
                {work.length ? <div className="text-xs text-zinc-500 dark:text-zinc-400">Also sent {work.join(' and ')}</div> : null}
              </div>
              <TimeAgo date={claim.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
              {/* A claim that carries edits or photos needs its full page, so the admin sees what approving publishes. */}
              {work.length || !market ? (
                <ReviewLink href={`/admin/claims/${claim.id}`} />
              ) : (
                <div className="flex flex-col gap-1 md:items-end">
                  <ClaimQuickDecision id={claim.id} marketName={market.name} />
                  <Link
                    href={`/admin/claims/${claim.id}`}
                    className="inline-flex min-h-11 items-center self-start text-xs font-medium text-green-700 hover:underline md:min-h-0 md:self-end dark:text-green-400"
                  >
                    Details
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function sectionsOf(changes: unknown): string[] {
  if (!changes || typeof changes !== 'object') return [];
  return LISTING_SECTIONS.filter((section) => section in changes).map((section) => SECTION_LABELS[section]);
}

function ChangesSection({ queue }: { queue: Queue }) {
  return (
    <Panel id="updates" title={`Listing updates (${queue.changes.length})`}>
      <ul className="divide-y">
        {queue.changes.map(({ change, user }) => {
          const sections = sectionsOf(change.changes);
          // Decided together with the sender's claim, which is still waiting.
          const withClaim = queue.claims.some(({ claim }) => claim.userId === change.userId && claim.marketId === change.marketId);
          return (
            <Row key={change.id} href={`/admin/changes/${change.id}`}>
              <MarketCell market={queue.markets.get(change.marketId)} fallbackId={change.marketId} />
              <PersonCell name={user.name} email={user.email} />
              <div className="min-w-0 text-zinc-700 dark:text-zinc-300">
                {sections.length ? sections.join(', ') : 'No sections'}
                {withClaim ? <div className="text-xs text-zinc-500 dark:text-zinc-400">Goes with their claim above</div> : null}
              </div>
              <TimeAgo date={change.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
            </Row>
          );
        })}
      </ul>
    </Panel>
  );
}

function PhotosSection({ queue }: { queue: Queue }) {
  // Photos from someone whose claim is still waiting are decided with that claim, not in bulk.
  const claimed = new Set(queue.claims.map(({ claim }) => `${claim.userId}:${claim.marketId}`));
  const free = queue.photos.filter((photo) => !claimed.has(`${photo.uploadedBy}:${photo.marketId}`)).map((photo) => photo.id);
  return (
    <Panel
      id="photos"
      title={`Photos (${queue.photos.length})`}
      action={free.length > 1 ? <ApprovePhotosButton ids={free} /> : null}
    >
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 p-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
        {queue.photos.map((photo) => {
          const market = queue.markets.get(photo.marketId);
          return (
            <PhotoReviewCard
              key={photo.id}
              photo={{
                id: photo.id,
                url: photo.blobUrl,
                alt: photo.alt,
                caption: photo.caption,
                uploaded: timeAgo(photo.createdAt),
                uploadedTitle: formatTimestamp(photo.createdAt),
                uploader: queue.photoUploaders.get(photo.id) ?? null,
              }}
              market={market ? { name: market.name, place: placeLabel(market), slug: market.slug } : null}
            />
          );
        })}
      </ul>
    </Panel>
  );
}

function BotRequestsSection({ queue }: { queue: Queue }) {
  return (
    <Panel id="bot" title={`Bot requests (${queue.botRequests.length})`}>
      <p className="border-b px-4 py-2 text-xs text-zinc-500 dark:text-zinc-400">
        The outreach bot publishes edits and photos itself. Removals and closures wait for you.
      </p>
      <ul className="divide-y">
        {queue.botRequests.map((row) => {
          const { title, detail, approveLabel } = describeBotAction(row);
          return (
            <li
              key={row.id}
              className="grid items-start gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_6.5rem_auto]"
            >
              <MarketCell market={queue.markets.get(row.marketId)} fallbackId={row.marketId} />
              <div className="min-w-0 space-y-1">
                <div className="font-medium">
                  {title}
                  {detail ? <Muted> · {detail}</Muted> : null}
                </div>
                <p className="whitespace-pre-line text-zinc-700 dark:text-zinc-300">{row.note}</p>
                {row.operatorEmail ? <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">From {row.operatorEmail}</p> : null}
              </div>
              <TimeAgo date={row.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
              <BotRequestDecision id={row.id} approveLabel={approveLabel} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function payloadText(payload: unknown, key: string): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function LegacySection({ rows, markets }: { rows: Queue['legacyClaims']; markets: Map<string, FarmerMarket> }) {
  return (
    <Panel id="older" title={`Older contact-form claims (${rows.length})`}>
      <p className="border-b px-4 py-2 text-xs text-zinc-500 dark:text-zinc-400">
        Sent through the contact form before accounts existed. Reply by email, then mark each one handled.
      </p>
      <ul className="divide-y">
        {rows.map((row) => {
          const name = payloadText(row.payload, 'name');
          const message = payloadText(row.payload, 'message');
          const source = payloadText(row.payload, 'source');
          const payloadSlug = payloadText(row.payload, 'market_slug');
          const market = row.marketId ? markets.get(row.marketId) : undefined;
          const slug = market?.slug ?? (payloadSlug && /^[a-z0-9-]{1,200}$/.test(payloadSlug) ? payloadSlug : undefined);
          return (
            <li key={row.id} className="grid gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_6.5rem_auto]">
              <div className="min-w-0">
                <div className="truncate">{name ?? 'No name'}</div>
                {row.email ? (
                  <a href={`mailto:${row.email}`} className="block truncate text-xs text-green-700 underline-offset-2 hover:underline dark:text-green-400">
                    {row.email}
                  </a>
                ) : (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">No email</div>
                )}
              </div>
              <div className="min-w-0 space-y-1">
                {slug ? (
                  <Link href={`/markets/${slug}`} className="font-medium hover:underline">
                    {market?.name ?? slug}
                  </Link>
                ) : (
                  <div className="text-zinc-500 dark:text-zinc-400">No market named</div>
                )}
                {market && placeLabel(market) ? <Muted> {placeLabel(market)}</Muted> : null}
                {message ? <p className="whitespace-pre-line text-zinc-700 dark:text-zinc-300">{message}</p> : null}
                {source ? <p className="text-xs text-zinc-500 dark:text-zinc-400">From {source}</p> : null}
              </div>
              <TimeAgo date={row.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
              <LegacyHandledButton id={row.id} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function VendorProfilesSection({ queue }: { queue: VendorQueue }) {
  return (
    <Panel id="vendor-profiles" title={`Vendor profiles (${queue.profiles.length})`}>
      <ul className="divide-y">
        {queue.profiles.map((profile) => (
          <li
            key={profile.id}
            className="grid items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_6rem_6.5rem_auto]"
          >
            <div className="min-w-0 truncate font-medium">{profile.name}</div>
            <div className="min-w-0 truncate text-zinc-700 dark:text-zinc-300">{profile.email}</div>
            <div className="text-zinc-700 dark:text-zinc-300">{profile.firstTime ? 'New vendor' : 'Update'}</div>
            {profile.submittedAt ? (
              <TimeAgo date={profile.submittedAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
            ) : (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">Unknown</span>
            )}
            <ReviewLink href={`/admin/vendors/${profile.id}`} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function VendorApplicationsSection({ queue }: { queue: VendorQueue }) {
  return (
    <Panel id="vendor-applications" title={`Vendor applications (${queue.applications.length})`}>
      <p className="border-b px-4 py-2 text-xs text-zinc-500 dark:text-zinc-400">
        These markets have no organizer on the site, so the decision is yours.
      </p>
      <ul className="divide-y">
        {queue.applications.map((application) => (
          <li
            key={application.id}
            className="grid items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_6.5rem_auto]"
          >
            <div className="min-w-0 truncate font-medium">{application.vendorName || 'No name yet'}</div>
            <div className="min-w-0">
              {application.market ? (
                <Link href={`/markets/${application.market.slug}`} className="block truncate hover:underline">
                  {application.market.name}
                </Link>
              ) : (
                <span className="text-zinc-500 dark:text-zinc-400">Unknown market</span>
              )}
            </div>
            <TimeAgo date={application.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
            <ReviewLink href={`/admin/vendors/${application.vendorId}#app-${application.id}`} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ReviewLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1 justify-self-start text-sm font-medium text-green-700 hover:underline md:min-h-0 md:justify-self-end dark:text-green-400"
    >
      Review
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}
