import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/organizer';
import { adminVendor } from '@/lib/vendors';
import { claimedListingFor } from '@/lib/directoryClaims';
import { attendanceLabel } from '@/lib/vendorRules';
import { Fact, Facts, Muted, Panel, StatusPill, TimeAgo } from '@/components/admin/bits';
import { placeLabel } from '@/components/admin/format';
import { VendorApplicationAdmin, type AdminApplicationProps } from '@/components/admin/VendorApplicationAdmin';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { answerText } from '@/lib/seasonRules';
import { VendorDangerZone } from '@/components/admin/VendorDangerZone';
import { VendorDecisionForm } from '@/components/admin/VendorDecisionForm';
import { DoneNotice } from '@/components/admin/DoneNotice';
import { ProfileDiff, ProfileReadOnly } from '@/components/admin/VendorProfileView';
import { privateVendorName, SOURCE_LABELS, VendorStatusPill, vendorStatus } from '@/components/admin/VendorStatus';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendor',
  robots: { index: false, follow: false },
};

const recordStatus = {
  pending: 'pending',
  approved: 'approved',
  denied: 'rejected',
  waitlisted: 'Wait-listed',
  withdrawn: 'Withdrawn',
} as const;
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default async function AdminVendorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string | string[] }>;
}) {
  const { done } = await searchParams;
  await requireAdmin();
  const { id } = await params;
  const vendor = await adminVendor(id);
  if (!vendor) notFound();

  // A private application never creates a directory review or grants impersonation access.
  if (vendor.marketOnly) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{privateVendorName(vendor.id)}</h1>
          <VendorStatusPill status="private" />
        </div>
        <MarketRecords records={vendor.applications} />
      </div>
    );
  }

  const claimed = await claimedListingFor(vendor.id, vendor.requestedListingId);
  const name = vendor.live?.name || vendor.proposed?.name || vendor.accountName || 'No name yet';
  const isLive = vendor.live !== null && !vendor.suspended;
  const status = vendorStatus({ state: vendor.state, live: isLive, suspended: vendor.suspended });
  // Only the legacy fallback review may cross into the interactive admin component.
  // Keep the organizer's submission, checklist and decision notes on the server.
  const records = vendor.applications.filter((application) => application.decider === 'organizer');
  const applications: AdminApplicationProps[] = vendor.applications
    .filter((application) => application.decider === 'admin')
    .map((application) => ({
      id: application.id,
      market: application.market
        ? { slug: application.market.slug, name: application.market.name, place: placeLabel(application.market) }
        : null,
      status: application.status,
      season: application.season ? { name: application.season.name, status: application.season.status } : null,
      category: (application.category && PRODUCT_LABELS[application.category as keyof typeof PRODUCT_LABELS]) || '',
      waitlistPlace: application.waitlist?.place ?? null,
      answers: application.answers.map((line) => ({
        id: line.question.id,
        label: line.question.label,
        required: line.question.required,
        text: line.value === null ? '' : answerText(line.value),
      })),
      waitingOnProfile: application.waitingOnProfile,
      days: attendanceLabel(application.days),
      stallNote: application.stallNote,
      message: application.message,
      decisionNote: application.decisionNote,
      createdAt: application.createdAt.toISOString(),
      checklist: application.checklist.map((line) => ({
        key: line.item.id,
        label: line.item.label,
        required: line.item.required,
        submission: line.submission,
      })),
    }));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <DoneNotice done={done} next />
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
          <VendorStatusPill status={status} />
        </div>
      </div>

      <Panel title="Account">
        <Facts>
          <Fact label="Email">
            <a href={`mailto:${vendor.email}`} className="text-green-700 underline-offset-2 hover:underline dark:text-green-400">
              {vendor.email}
            </a>
            {vendor.accountName ? <Muted>{` (${vendor.accountName})`}</Muted> : null}
          </Fact>
          <Fact label="Source">{SOURCE_LABELS[vendor.source] ?? vendor.source}</Fact>
          {claimed ? (
            <Fact label={vendor.requestedListingId ? 'Requested listing' : 'Claimed listing'}>
              <Link href={`/vendors/${claimed.slug}`} className="text-green-700 underline-offset-2 hover:underline dark:text-green-400">
                {claimed.name}
              </Link>
              {claimed.place ? <Muted>{` (${claimed.place})`}</Muted> : null}
              <Muted> Check the email matches this business before approving.</Muted>
            </Fact>
          ) : null}
          <Fact label="Joined">
            <TimeAgo date={vendor.createdAt} />
          </Fact>
          <Fact label="Announcements">{vendor.announcementsOptOut ? 'Opted out' : 'Subscribed'}</Fact>
          <Fact label="Public page">
            {isLive ? (
              <Link href={`/vendors/${vendor.slug}`} className="text-green-700 underline-offset-2 hover:underline dark:text-green-400">
                {`/vendors/${vendor.slug}`}
              </Link>
            ) : (
              <Muted>Not live</Muted>
            )}
          </Fact>
        </Facts>
      </Panel>

      <ProfileSection vendor={vendor} />

      {records.length > 0 && <MarketRecords records={records} />}

      {applications.length > 0 && (
        <Panel title={`Markets without an organizer (${applications.length})`}>
          <div className="divide-y">
            {applications.map((application) => (
              <VendorApplicationAdmin key={application.id} vendorId={vendor.id} application={application} />
            ))}
          </div>
        </Panel>
      )}

      <Panel title="Danger zone" className="border-red-200 dark:border-red-900/60">
        <VendorDangerZone vendorId={vendor.id} name={name} suspended={vendor.suspended} />
      </Panel>
    </div>
  );
}

function MarketRecords({ records }: { records: NonNullable<Awaited<ReturnType<typeof adminVendor>>>['applications'] }) {
  if (!records.length) return <Muted>No market records yet.</Muted>;
  return (
    <Panel title={`Market records (${records.length})`}>
      <p className="px-4 pt-3 text-sm text-muted-foreground">
        The organizer reviews the application. Amounts are estimates. No payment was collected here.
      </p>
      <ul className="divide-y">
        {records.map(({ id, market, season, createdAt, status, estimateCents, approvedEstimateCents }) => (
          <li key={id} id={`app-${id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium break-words">{market?.name ?? 'Unknown market'}</p>
              <p className="text-xs text-muted-foreground">
                {season?.name && `${season.name} · `}Submitted <TimeAgo date={createdAt} /> · Ref {id.slice(0, 8)}
              </p>
            </div>
            <StatusPill status={recordStatus[status]} />
            <dl className="flex gap-5 text-right tabular-nums">
              <div>
                <dt className="text-xs text-muted-foreground">Original estimate</dt>
                <dd>{estimateCents == null ? '—' : dollars.format(estimateCents / 100)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Approved estimate</dt>
                <dd>{approvedEstimateCents == null ? '—' : dollars.format(approvedEstimateCents / 100)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ProfileSection({ vendor }: { vendor: NonNullable<Awaited<ReturnType<typeof adminVendor>>> }) {
  const { state, proposed, live } = vendor;

  if (state === 'pending' && proposed) {
    return (
      <Panel title={live ? 'Profile update to review' : 'New profile to review'}>
        <ProfileDiff live={live} proposed={proposed} changed={vendor.changedFields} />
        <VendorDecisionForm vendorId={vendor.id} firstTime={live === null} submittedAt={vendor.submittedAt?.toISOString() ?? ''} />
      </Panel>
    );
  }

  if (state === 'rejected' && proposed) {
    return (
      <Panel title="Rejected proposal">
        <div className="border-b px-4 py-3 text-sm">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Note sent to the vendor</p>
          <p className="break-words whitespace-pre-line">{vendor.reviewNote || <Muted>No note was sent.</Muted>}</p>
        </div>
        <ProfileDiff live={live} proposed={proposed} changed={vendor.changedFields} />
      </Panel>
    );
  }

  if (state === 'draft' && proposed) {
    return (
      <Panel title="Draft, not submitted">
        <ProfileReadOnly profile={proposed} />
      </Panel>
    );
  }

  if (live) {
    return (
      <Panel title="Live profile">
        <ProfileReadOnly profile={live} />
      </Panel>
    );
  }

  return (
    <Panel title="Profile">
      <p className="px-4 py-3 text-sm text-zinc-500 dark:text-zinc-400">The vendor has not started a profile.</p>
    </Panel>
  );
}
