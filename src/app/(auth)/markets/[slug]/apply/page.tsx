import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { resolveMarketSlug } from '@/lib/marketSlug';
import { displayName } from '@/lib/seo';
import { AuthShell } from '@/components/organizer/auth/AuthShell';
import { EmailCodeForm } from '@/components/organizer/auth/EmailCodeForm';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Apply to sell at this market',
  robots: { index: false, follow: false },
};

/**
 * The link an organizer sends to vendors: /markets/<slug>/apply. A vendor
 * enters their email, types the code we send, and lands on the application
 * for this market, setting up their vendor page first if they have none.
 */
export default async function MarketApplyPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ season?: string | string[] }>;
}) {
  const { season } = await searchParams;
  if (season !== undefined && (typeof season !== 'string' || !/^[a-f0-9-]{36}$/.test(season))) notFound();
  const { slug: rawSlug } = await params;
  // A link shared last season may carry an old slug: follow it to the
  // current one so the URL the vendor sees matches the market.
  const slug = resolveMarketSlug(rawSlug);
  if (!slug) notFound();
  if (slug !== rawSlug) redirect(`/markets/${slug}/apply${season ? `?season=${season}` : ''}`);

  const market = await getPublishedMarket(slug);
  if (!market) notFound();

  const next = `/vendor/markets/apply?market=${encodeURIComponent(market.slug)}${season ? `&season=${season}` : ''}`;
  const user = await getSessionUser();
  if (user?.emailVerified) redirect(next);

  const name = displayName(market.name);
  const place = [market.city, market.state].filter(Boolean).join(', ');

  return (
    <AuthShell
      title={`Sell at ${name}`}
      description={place}
      footer={<Link href={`/sign-in?method=password&next=${encodeURIComponent(next)}`} className={TEXT_LINK}>Sign in with your password</Link>}
    >
      <EmailCodeForm next={next} surface="sign_in" />
    </AuthShell>
  );
}
