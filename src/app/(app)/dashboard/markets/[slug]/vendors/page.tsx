import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarRange, ChevronRight, FileCheck2, Globe, Inbox, MapPinned, Settings2, Users } from 'lucide-react';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketVendorDesk, type DeskApplication } from '@/lib/vendors';
import { complianceBoard } from '@/lib/compliance';
import { ExpiredPaperworkBadge } from '@/components/compliance/bits';
import { attendanceLabel } from '@/lib/vendorRules';
import { getOutreachVendors, type OutreachVendor } from '@/lib/directoryVendors';
import { ProductIconBadge, productCodeIcon } from '@/components/ProductIcon';
import { SocialIcon } from '@/components/SocialIconLinks';
import { TimeAgo } from '@/components/admin/bits';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { ApplyLink } from '@/components/organizer/vendors/ApplyLink';
import { ChecklistEditor } from '@/components/organizer/vendors/ChecklistEditor';
import { DeskTabs } from '@/components/organizer/vendors/DeskTabs';
import { WaitlistList } from '@/components/organizer/season/WaitlistList';
import type { SeasonView } from '@/lib/seasonsData';
import type { CategoryStanding } from '@/lib/seasonRules';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { formatDay } from '@/components/vendor/bits';
import {
  ConfirmedPill,
  categoryLabel,
  VendorThumb,
  productsLabel,
  progressSummary,
  readDeskTab,
} from '@/components/organizer/vendors/bits';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendors',
  robots: { index: false, follow: false },
};

export default async function VendorDeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[]; season?: string | string[] }>;
}) {
  const { slug } = await params;
  const { tab, season: seasonParam } = await searchParams;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/vendors`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const [desk, paperwork] = await Promise.all([
    marketVendorDesk(user, market, typeof seasonParam === 'string' ? seasonParam : null),
    complianceBoard(user, market),
  ]);
  if (!desk) notFound();
  const { season, seasons } = desk;
  const ended = season.status === 'past';
  // Organizer only: which vendors have an expired document. Never shown on a public page.
  const expiredPaperwork = new Set((paperwork?.vendors ?? []).filter((vendor) => vendor.buckets.includes('expired')).map((vendor) => vendor.applicationId));

  const base = `/dashboard/markets/${market.slug}/vendors`;
  const lat = market.location?.lat;
  const lon = market.location?.lon;
  const nearby = typeof lat === 'number' && typeof lon === 'number' ? await getOutreachVendors(lat, lon) : [];
  const pending = desk.applications.filter((row) => row.status === 'pending');
  const approved = desk.applications.filter((row) => row.status === 'approved');
  const denied = desk.applications.filter((row) => row.status === 'denied');
  const waitlisted = desk.applications.filter((row) => row.status === 'waitlisted');
  const fullCodes = new Set(desk.standings.filter((standing) => standing.full).map((standing) => standing.code as string));
  const place = [market.city, market.state].filter(Boolean).join(', ');

  return (
    <div className="mx-auto flex max-w-3xl min-w-0 flex-col gap-3">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          <span className="sr-only">Vendors at </span>
          {market.name}
        </h1>
        {place ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{place}</p> : null}
      </header>

      <details className="rounded-lg border bg-white dark:bg-zinc-900">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">
          Share application link
          {!desk.checklist.settings.accepting ? ' · Applications paused' : ''}
        </summary>
        <ApplyLink url={desk.applyUrl} accepting={desk.checklist.settings.accepting} />
      </details>

      <SeasonStrip base={base} slug={market.slug} accepting={desk.checklist.settings.accepting} season={season} current={seasons.current} upcoming={seasons.upcoming} past={seasons.past} waitingElsewhere={desk.waitingElsewhere} />
      {paperwork ? (
        paperwork.rules > 0 ? (
          <PaperworkLink href={`${base}/paperwork`} rules={paperwork.rules} counts={paperwork.counts} />
        ) : (
          <Link href={`${base}/paperwork?tab=rules`} className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-green-700 hover:underline dark:text-green-400">
            <FileCheck2 aria-hidden="true" className="size-4" /> Set paperwork rules
          </Link>
        )
      ) : null}

      <DeskTabs
        initialTab={readDeskTab(tab)}
        pendingCount={desk.counts.pending}
        applications={
          <div className="flex flex-col gap-3">
            {desk.hasOrganizer ? null : (
              <FormAlert tone="info">
                This market has no organizer yet, so Farmer Markets decides these applications.
              </FormAlert>
            )}
            {pending.length === 0 ? (
              <EmptyState icon={<Inbox aria-hidden="true" className="size-6" />} title={ended ? 'Nothing was left waiting' : 'No applications waiting'}>
                {ended
                  ? 'This season has ended. Its vendors are under Vendors.'
                  : 'Vendors apply from your application link above. Once they send one, it shows up here and we email you. Set the documents you want them to send under Checklist.'}
              </EmptyState>
            ) : (
              <>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">Oldest first, so nobody waits too long.</p>
                <ul className="flex flex-col gap-3">
                  {pending.map((application) => (
                    <li key={application.id}>
                      <PendingCard application={application} href={`${base}/${application.id}`} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {waitlisted.length > 0 ? (
              <section aria-labelledby="waitlist" className="mt-3 flex flex-col gap-2">
                <div>
                  <h2 id="waitlist" className="text-base font-semibold tracking-tight">
                    Wait-list <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{waitlisted.length}</span>
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    In line for a spot, first at the top. Give the spot to approve a vendor and email them.
                  </p>
                </div>
                <WaitlistList
                  slug={market.slug}
                  readOnly={ended}
                  entries={waitlisted.map((application) => ({
                    id: application.id,
                    place: application.waitlistPlace ?? 0,
                    name: application.vendor.name,
                    detail: categoryLabel(application.category) || productsLabel(application.vendor.products),
                    categoryFull: Boolean(application.category && fullCodes.has(application.category)),
                    canApprove: application.vendor.live,
                  }))}
                />
              </section>
            ) : null}
          </div>
        }
        vendors={
          <div className="flex flex-col gap-6">
            <section aria-labelledby="approved-vendors" className="flex flex-col gap-3">
              <h2 id="approved-vendors" className="text-base font-semibold tracking-tight">
                Approved <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{approved.length}</span>
              </h2>
              <CategoryStandings standings={desk.standings} limited={season.categories.limited} />
              {approved.length === 0 ? (
                <EmptyState icon={<Users aria-hidden="true" className="size-6" />} title="No approved vendors yet">
                  {season.status === 'upcoming'
                    ? `Vendors you approve for the ${season.name} show up here, and on your market page once that season starts.`
                    : 'Vendors you approve show up here and on your market page.'}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                  {approved.map((application) => (
                    <li key={application.id}>
                      <VendorRow application={application} href={`${base}/${application.id}`} expiredPaperwork={expiredPaperwork.has(application.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <NearbyOutreach vendors={nearby} />

            {denied.length > 0 ? (
              <section aria-labelledby="denied-vendors" className="flex flex-col gap-2">
                <h2 id="denied-vendors" className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">
                  Not approved <span className="font-normal tabular-nums">{denied.length}</span>
                </h2>
                <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                  {denied.map((application) => (
                    <li key={application.id}>
                      <VendorRow application={application} href={`${base}/${application.id}`} quiet />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        }
        checklist={<ChecklistEditor slug={market.slug} checklist={desk.checklist} />}
      />
    </div>
  );
}

const SEASON_TAB =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-green-700/40';

function windowLine(season: SeasonView): string {
  if (season.status === 'past') return 'This season has ended.';
  if (season.window === 'not_yet') return `Applications open on ${formatDay(season.applicationsOpenOn!)}.`;
  if (season.window === 'closed') return `Applications closed on ${formatDay(season.applicationsCloseOn!)}.`;
  return season.applicationsCloseOn ? `Taking applications until ${formatDay(season.applicationsCloseOn)}.` : 'Taking applications.';
}

/** Which season the desk shows, how its applications stand, and the way to its settings. */
function SeasonStrip({
  base,
  slug,
  season,
  accepting,
  current,
  upcoming,
  past,
  waitingElsewhere,
}: {
  base: string;
  slug: string;
  season: SeasonView;
  accepting: boolean;
  current: SeasonView;
  upcoming: SeasonView | null;
  past: SeasonView[];
  waitingElsewhere: number;
}) {
  const tabs = [
    { season: current, href: base, tag: 'Current' },
    ...(upcoming ? [{ season: upcoming, href: `${base}?season=${upcoming.id}`, tag: 'Next' }] : []),
  ];
  const settingsHref = `/dashboard/markets/${slug}/season${season.status === 'upcoming' ? '?season=next' : ''}`;
  return (
    <section aria-labelledby="desk-season" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="desk-season" className="flex items-center gap-2 text-sm font-semibold break-words text-zinc-900 dark:text-zinc-100">
            <CalendarRange aria-hidden="true" className="size-4 shrink-0 text-zinc-500" />
            {season.name}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            {[season.startsOn && season.endsOn ? `${formatDay(season.startsOn)} to ${formatDay(season.endsOn)}.` : null, (!accepting && season.status !== 'past' ? 'Applications paused in Checklist.' : windowLine(season))]
              .filter(Boolean)
              .join(' ')}
          </p>
        </div>
        {season.status === 'past' ? null : (
          <Link
            href={settingsHref}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-zinc-200 px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Settings2 aria-hidden="true" className="size-4" />
            Season and form
          </Link>
        )}
      </div>
      {tabs.length > 1 || season.status === 'past' ? (
        <nav aria-label="Seasons" className="mt-3 flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const active = tab.season.id === season.id;
            return (
              <Link
                key={tab.tag}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  SEASON_TAB,
                  active
                    ? 'border-green-700 bg-green-700 text-white dark:border-green-600'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300',
                )}
              >
                <span className="break-words">{tab.season.name}</span>
                <span className={cn('text-xs font-normal', active ? 'text-green-100' : 'text-zinc-500 dark:text-zinc-400')}>{tab.tag}</span>
                {!active && waitingElsewhere > 0 && season.status !== 'past' ? (
                  <span className="rounded-full bg-green-700 px-1.5 py-px text-xs font-semibold text-white tabular-nums">
                    {waitingElsewhere}
                    <span className="sr-only"> waiting</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      ) : null}
      {past.length > 0 ? (
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          Past seasons:{' '}
          {past.map((old, index) => (
            <span key={old.id}>
              {index > 0 ? ', ' : null}
              {old.id === season.id ? (
                <span className="font-medium text-zinc-900 dark:text-zinc-100">{old.name}</span>
              ) : (
                <Link href={`${base}?season=${old.id}`} className="font-medium text-green-700 underline underline-offset-2 dark:text-green-400">
                  {old.name}
                </Link>
              )}
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}

/** Approved vendors per category against the season's limits. Hidden until the organizer limits something. */
function CategoryStandings({ standings, limited }: { standings: CategoryStanding[]; limited: boolean }) {
  const shown = standings.filter((standing) => limited || standing.cap !== null);
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Spots by category">
      {shown.map((standing) => (
        <li
          key={standing.code}
          className={cn(
            'rounded-full border px-2.5 py-1 text-xs',
            standing.full
              ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300',
          )}
        >
          {PRODUCT_LABELS[standing.code]}{' '}
          <span className="font-semibold tabular-nums">
            {standing.cap === null ? standing.approved : `${standing.approved} of ${standing.cap}`}
          </span>
          {standing.full ? ', full' : null}
        </li>
      ))}
    </ul>
  );
}

/** The way into the paperwork board, with what needs the organizer in one line. */
function PaperworkLink({ href, rules, counts }: { href: string; rules: number; counts: { expired: number; missing: number; waiting: number; expiring: number } }) {
  const parts = [
    counts.expired ? `${counts.expired} expired` : null,
    counts.missing ? `${counts.missing} missing` : null,
    counts.waiting ? `${counts.waiting} to review` : null,
    counts.expiring ? `${counts.expiring} expiring soon` : null,
  ].filter(Boolean);
  const attention = counts.expired + counts.missing + counts.waiting > 0;
  const detail = rules === 0 ? 'Ask for insurance, permits and licenses by what each vendor sells.' : parts.length ? parts.join(', ') : 'Every vendor is up to date.';
  return (
    <Link
      href={rules === 0 ? `${href}?tab=rules` : href}
      className="flex min-h-16 items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs outline-none transition-colors hover:border-zinc-300 focus-visible:ring-2 focus-visible:ring-green-700/40 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
    >
      <FileCheck2 aria-hidden="true" className="size-5 shrink-0 text-green-700 dark:text-green-400" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Paperwork</span>
        <span className={cn('text-sm break-words', attention ? 'text-amber-900 dark:text-amber-200' : 'text-zinc-600 dark:text-zinc-400')}>{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-zinc-400" />
    </Link>
  );
}

function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
      <span className="flex size-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
        {icon}
      </span>
      <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
      <p className="mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">{children}</p>
    </div>
  );
}

/** A pending application as a card; the whole card opens it. */
function PendingCard({ application, href }: { application: DeskApplication; href: string }) {
  const sells = productsLabel(application.vendor.products);
  const days = attendanceLabel(application.days);
  const docs = progressSummary(application.progress);
  return (
    <article className="relative flex gap-3 rounded-xl border border-zinc-200 bg-white p-3 shadow-xs transition-colors focus-within:ring-2 focus-within:ring-green-700/40 hover:border-zinc-300 sm:gap-4 sm:p-4 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700">
      <VendorThumb url={application.vendor.cover?.url} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-base leading-6 font-semibold break-words text-zinc-900 dark:text-zinc-50">
          <Link href={href} className="outline-none after:absolute after:inset-0 after:rounded-xl">
            {application.vendor.name}
          </Link>
        </h3>
        {sells ? <p className="text-sm break-words text-zinc-700 dark:text-zinc-300">{sells}</p> : null}
        {days ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{days}</p> : null}
        <p className={cn('text-sm', docs.attention ? 'text-amber-900 dark:text-amber-200' : 'text-zinc-600 dark:text-zinc-400')}>{docs.text}</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Applied <TimeAgo date={application.createdAt} />
        </p>
      </div>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 self-center text-zinc-400" />
    </article>
  );
}

/** One row in the Vendors tab. */
function VendorRow({
  application,
  href,
  quiet = false,
  expiredPaperwork = false,
}: {
  application: DeskApplication;
  href: string;
  quiet?: boolean;
  expiredPaperwork?: boolean;
}) {
  const sells = productsLabel(application.vendor.products);
  const days = attendanceLabel(application.days);
  const detail = [sells, days].filter(Boolean).join(' · ');
  return (
    <Link
      href={href}
      className={cn(
        'flex min-h-14 items-center gap-3 px-3 py-3 outline-none focus-visible:bg-zinc-50 hover:bg-zinc-50 sm:px-4 dark:focus-visible:bg-zinc-800/60 dark:hover:bg-zinc-800/60',
        quiet && 'py-2.5',
      )}
    >
      {quiet ? null : <VendorThumb url={application.vendor.cover?.url} className="size-11 sm:size-12" />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            'break-words',
            quiet ? 'text-sm text-zinc-700 dark:text-zinc-300' : 'text-sm font-semibold text-zinc-900 dark:text-zinc-50',
          )}
        >
          {application.vendor.name}
        </span>
        {!quiet && detail ? <span className="text-sm break-words text-zinc-600 dark:text-zinc-400">{detail}</span> : null}
        {quiet && application.decidedAt ? (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Decided <TimeAgo date={application.decidedAt} />
          </span>
        ) : null}
        {!quiet && (application.confirmed || expiredPaperwork) ? (
          <span className="mt-1 flex flex-wrap gap-1.5">
            {application.confirmed ? <ConfirmedPill /> : null}
            {expiredPaperwork ? <ExpiredPaperworkBadge /> : null}
          </span>
        ) : null}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
    </Link>
  );
}

const SOCIAL_NAMES: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', x: 'X' };
const OUTREACH_LINK =
  'inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-medium text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/40';

/**
 * Vendors based near the market, from the imported directory, so an
 * organizer can reach out and send their application link. Distance only:
 * none of them has applied.
 */
function NearbyOutreach({ vendors }: { vendors: OutreachVendor[] }) {
  return (
    <section aria-labelledby="nearby-vendors" className="flex flex-col gap-3">
      <div>
        <h2 id="nearby-vendors" className="text-base font-semibold tracking-tight">
          Vendors near you <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">{vendors.length}</span>
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Farms and makers based within about 30 miles. Reach out on their site or socials and send your application link.
        </p>
      </div>
      {vendors.length === 0 ? (
        <EmptyState icon={<MapPinned aria-hidden="true" className="size-6" />} title="No vendors listed nearby yet">
          As more vendors join Farmer Markets, the ones close to you show up here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {vendors.map((vendor) => {
            const sells = productsLabel(vendor.productCodes) || vendor.vendorType || '';
            const miles = Math.max(1, Math.round(vendor.distanceKm * 0.621371));
            const links = [
              ...(vendor.website ? [{ label: 'Website', href: vendor.website, platform: 'other' as const }] : []),
              ...vendor.socialProfiles.map((s) => ({ label: SOCIAL_NAMES[s.platform] ?? 'Social', href: s.url, platform: s.platform })),
            ];
            return (
              <li key={vendor.slug} className="flex gap-3 px-3 py-3 sm:px-4">
                {vendor.cover ? (
                  <VendorThumb url={vendor.cover.url} className="size-11 sm:size-12" />
                ) : (
                  <ProductIconBadge icon={productCodeIcon(vendor.productCodes[0] ?? '')} className="size-11 sm:size-12" />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link
                    href={`/vendors/${vendor.slug}`}
                    target="_blank"
                    className="text-sm font-semibold break-words text-zinc-900 hover:underline dark:text-zinc-50"
                  >
                    {vendor.name}
                  </Link>
                  {sells ? <span className="text-sm break-words text-zinc-600 dark:text-zinc-400">{sells}</span> : null}
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {[vendor.place, `${miles} mi away`, vendor.claimed ? 'On Farmer Markets' : null].filter(Boolean).join(' · ')}
                  </span>
                  {links.length ? (
                    <div className="-ml-2 mt-1 flex flex-wrap gap-x-1">
                      {links.map((link) => (
                        <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer nofollow" className={OUTREACH_LINK}>
                          {link.platform === 'other' ? (
                            <Globe aria-hidden="true" className="size-3.5" />
                          ) : (
                            <SocialIcon platform={link.platform} className="size-3.5" />
                          )}
                          {link.label}
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
