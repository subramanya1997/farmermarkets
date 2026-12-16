import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketRoster } from '@/lib/rosterInvites';
import { RosterImporter } from '@/components/organizer/roster/RosterImporter';
import { RosterList } from '@/components/organizer/roster/RosterList';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Import vendors',
  robots: { index: false, follow: false },
};

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

export default async function RosterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/roster`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const roster = await marketRoster(user, market);
  if (!roster) notFound();
  const accepted = roster.counts.checking + roster.counts.ready + roster.counts.approved + roster.counts.closed;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <p className="text-sm font-medium text-green-700 dark:text-green-400">{market.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Import vendors</h1>
      </header>

      {roster.invites.length > 0 ? (
        <dl className="grid grid-cols-3 divide-x divide-zinc-200 rounded-xl border border-zinc-200 bg-white text-center shadow-xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {[
            ['Invited', roster.invites.length],
            ['Accepted', accepted],
            ['On your list', roster.counts.approved],
          ].map(([label, value]) => (
            <div key={label} className="px-2 py-3">
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              <dt className="text-xs text-zinc-500 dark:text-zinc-400">{label}</dt>
            </div>
          ))}
        </dl>
      ) : null}

      {roster.accepting ? null : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          Applications paused. Invited vendors can’t join yet.{' '}
          <Link href={`/dashboard/markets/${market.slug}/vendors?tab=checklist`} className="font-medium underline underline-offset-2">
            Turn applications on
          </Link>
        </p>
      )}

      <RosterImporter
        slug={market.slug}
        marketName={market.name}
        emailsLeftToday={roster.emailsLeftToday}
        existing={roster.invites.map((invite) => invite.email)}
      />

      {roster.invites.length > 0 ? (
        <RosterList
          slug={market.slug}
          ready={roster.counts.ready}
          rows={roster.invites.map((invite) => ({
            id: invite.id,
            email: invite.email,
            name: invite.name,
            state: invite.state,
            when: invite.acceptedAt ? `Accepted ${dayFormat.format(invite.acceptedAt)}` : invite.sentAt ? `Sent ${dayFormat.format(invite.sentAt)}` : '',
            canResend: invite.canResend,
            applicationId: invite.applicationId,
          }))}
        />
      ) : null}
    </div>
  );
}
