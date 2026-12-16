import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { canEditMarket, getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { AuthShell } from '@/components/organizer/auth/AuthShell';
import { EmailCodeForm } from '@/components/organizer/auth/EmailCodeForm';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Claim this market',
  robots: { index: false, follow: false },
};

/**
 * The one link an organizer needs: /markets/<slug>/claim. They enter their
 * email, type the code we send, and land on the listing editor if they
 * already manage the market (the outreach bot may have set that up, see
 * docs/organizer-bot.md) or on the claim form if not.
 */
export default async function MarketClaimPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const market = await getPublishedMarket(slug.toLowerCase());
  if (!market) notFound();

  const user = await getSessionUser();
  if (user?.emailVerified) {
    redirect(
      (await canEditMarket(user, market.id))
        ? `/dashboard/markets/${market.slug}`
        : `/dashboard/claim?market=${market.slug}`,
    );
  }

  const place = [market.city, market.state].filter(Boolean).join(', ');
  const here = `/markets/${market.slug}/claim`;

  return (
    <AuthShell
      title={market.name}
      description={[place, 'Sign in to manage this listing.'].filter(Boolean).join(' · ')}
      footer={
        <>
          <Link href={`/sign-in?method=password&next=${encodeURIComponent(here)}`} className={TEXT_LINK}>
            Sign in with a password
          </Link>
          <p>
            <Link href="/for-market-operators" className={TEXT_LINK}>
              Find another market
            </Link>
          </p>
        </>
      }
    >
      <EmailCodeForm next={here} surface="claim" />
    </AuthShell>
  );
}
