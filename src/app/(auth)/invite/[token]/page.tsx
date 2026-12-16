import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { readVendorDraft } from '@/lib/vendorProfile';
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

  const draft = readVendorDraft(vendor?.proposed);

  if (invite.status === 'accepted') {
    return (
      <AuthShell title="You already accepted" description="Sign in to see where it stands.">
        <EmailCodeForm next={`/vendor/markets/apply?market=${encodeURIComponent(market.slug)}`} surface="sign_in" />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={`${name} invited you`}
      description={[place, !signedIn && invite.businessName].filter(Boolean).join(' · ')}
    >
      {signedIn ? (
        <AcceptInviteForm
          token={token}
          initialName={draft.name || invite.businessName}
          initialProducts={draft.products.length ? draft.products : invite.products}
          existingName={hasPage ? (vendor?.name ?? '') : null}
        />
      ) : (
        <EmailCodeForm next={`/invite/${token}`} surface="sign_in" />
      )}
    </AuthShell>
  );
}
