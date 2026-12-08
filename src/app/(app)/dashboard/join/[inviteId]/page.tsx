import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MapPin, Users } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { teamInviteFor } from '@/lib/teams';
import { ROLE_LABELS, ROLE_SUMMARIES } from '@/lib/marketRoles';
import { buttonVariants } from '@/components/ui/button';
import { JoinTeam } from '@/components/organizer/team/JoinTeam';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Join a market team',
  robots: { index: false, follow: false },
};

/** Where the link in a team invitation email lands, once signed in. */
export default async function JoinTeamPage({ params }: { params: Promise<{ inviteId: string }> }) {
  const { inviteId } = await params;
  const user = await requireOrganizer(`/dashboard/join/${inviteId}`);
  const invite = await teamInviteFor(user, inviteId);
  if (!invite) notFound();
  const { market } = invite;
  const place = [market.city, market.state].filter(Boolean).join(', ');
  const role = ROLE_LABELS[invite.role].toLowerCase();

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header className="space-y-1">
        <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
          <Users className="size-5" />
        </span>
        <h1 className="pt-2 text-2xl font-semibold tracking-tight">Help run {market.name}</h1>
        {place ? (
          <p className="flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {place}
          </p>
        ) : null}
      </header>

      {invite.state === 'open' ? (
        <>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <p>
              {invite.inviterEmail ? <span className="font-medium">{invite.inviterEmail}</span> : 'An owner of this market'} invited you to join as{' '}
              {role === 'owner' ? 'an' : 'a'} <span className="font-medium">{role}</span>.
            </p>
            <p className="mt-1.5 text-zinc-600 dark:text-zinc-400">{ROLE_SUMMARIES[invite.role]}</p>
          </div>
          <JoinTeam inviteId={invite.id} />
        </>
      ) : (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <p>
            {invite.state === 'already_member'
              ? 'You are already on this team.'
              : invite.state === 'other_account'
                ? `This invitation was sent to ${invite.sentTo}, and you are signed in as ${user.email}. Sign out and sign in with that address to accept it.`
                : 'This invitation is no longer open. Ask the market owner to send a new one.'}
          </p>
          <Link
            href={invite.state === 'already_member' ? `/dashboard/markets/${market.slug}` : '/dashboard'}
            className={cn(buttonVariants({ variant: 'outline' }), 'h-11 w-full')}
          >
            {invite.state === 'already_member' ? 'Open the market' : 'Go to your dashboard'}
          </Link>
        </div>
      )}
    </div>
  );
}
