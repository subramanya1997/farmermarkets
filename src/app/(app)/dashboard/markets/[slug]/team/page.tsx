import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { marketTeam } from '@/lib/teams';
import { TeamManager } from '@/components/organizer/team/TeamManager';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Team',
  robots: { index: false, follow: false },
};

const sentFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireOrganizer(`/dashboard/markets/${slug}/team`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const team = await marketTeam(user, market);
  // Not on the team (a claimant still waiting included): nothing to see here.
  if (!team) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <p className="text-sm font-medium text-green-700 dark:text-green-400">{market.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {team.canManageTeam
            ? 'Add the people who help you run the market, and choose what each can do.'
            : 'The people who run this market with you.'}
        </p>
      </header>
      <TeamManager
        slug={market.slug}
        marketName={market.name}
        canManageTeam={team.canManageTeam}
        owners={team.owners}
        members={team.members.map(({ userId, name, email, role, you }) => ({ userId, name, email, role, you }))}
        invites={team.invites.map((invite) => ({
          id: invite.id,
          email: invite.email,
          role: invite.role,
          sent: sentFormat.format(invite.sentAt),
          canResend: invite.canResend,
        }))}
      />
    </div>
  );
}
