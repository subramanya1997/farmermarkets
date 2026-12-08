import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MapPin } from 'lucide-react';
import { getSessionUser } from '@/lib/organizer';
import { rosterInviteByToken } from '@/lib/rosterInvites';
import { getVendorForUser } from '@/lib/vendors';
import { displayName } from '@/lib/seo';
import { AuthShell } from '@/components/organizer/auth/AuthShell';
import { EmailCodeForm } from '@/components/organizer/auth/EmailCodeForm';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';
import { AcceptInviteForm } from '@/components/vendor/AcceptInviteForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your market invited you',
  robots: { index: false, follow: false },
};

/**
 * The personal link in a roster invitation: /invite/<token>. The vendor signs
 * in with an emailed code, then accepts with their details already filled
 * in. Nothing is created for them before they accept.
 */
export default async function RosterInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await rosterInviteByToken(token);

  if (!invite) {
    return (
      <AuthShell title="This invitation is not open" description="The link may be old, or the market sent you a newer one.">
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Use the link in the most recent email from your market, or ask them to send it again. You can also{' '}
          <Link href="/for-vendors" className={TEXT_LINK}>
            set up a vendor page yourself
          </Link>
          .
        </p>
      </AuthShell>
    );
  }

  const { market } = invite;
  const name = displayName(market.name);
  const place = [market.city, market.state].filter(Boolean).join(', ');
  const user = await getSessionUser();
  const signedIn = Boolean(user?.emailVerified);
  if (signedIn && invite.status === 'accepted') redirect(`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}`);
  const vendor = signedIn && user ? await getVendorForUser(user.id) : null;
  const hasPage = Boolean(vendor && (vendor.profile || vendor.status !== 'draft'));

  const card = (
    <div className="mb-5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{name}</p>
      {place ? (
        <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          {place}
        </p>
      ) : null}
      {invite.businessName ? (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Invitation for <span className="font-medium text-zinc-900 dark:text-zinc-100">{invite.businessName}</span>
        </p>
      ) : null}
    </div>
  );

  if (invite.status === 'accepted') {
    return (
      <AuthShell title="You already accepted" description="Sign in to see where it stands.">
        {card}
        <EmailCodeForm next={`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}`} surface="sign_in" />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={`${name} invited you`}
      description={
        signedIn
          ? 'Check your details and accept. That is all.'
          : 'Your market keeps its vendor list here. Sign in with your email to accept. We send you a code, no password needed.'
      }
      footer={
        <p>
          New to vendor pages?{' '}
          <Link href="/for-vendors" className={TEXT_LINK}>
            See how they work
          </Link>
        </p>
      }
    >
      {card}
      {signedIn ? (
        <AcceptInviteForm
          token={token}
          marketName={name}
          initialName={invite.businessName}
          initialProducts={invite.products}
          existingName={hasPage ? (vendor?.name ?? '') : null}
        />
      ) : (
        <EmailCodeForm next={`/invite/${token}`} surface="sign_in" />
      )}
    </AuthShell>
  );
}
