import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CalendarClock, MapPin, Store } from 'lucide-react';
import { getSessionUser } from '@/lib/organizer';
import { getDirectoryVendorBySlug } from '@/lib/directoryVendors';
import { getVendorForUser } from '@/lib/vendors';
import { placeLabel } from '@/lib/directoryVendorRules';
import { AuthShell } from '@/components/organizer/auth/AuthShell';
import { EmailCodeForm } from '@/components/organizer/auth/EmailCodeForm';
import { TEXT_LINK } from '@/components/organizer/auth/FormBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Claim this vendor page',
  robots: { index: false, follow: false },
};

/**
 * /vendors/<slug>/claim for an imported listing. The owner enters their
 * email, types the code we send, and lands in the vendor area with the
 * listing's details already filled in. The page itself changes only after
 * an admin approves their profile.
 */
export default async function VendorClaimPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const listing = await getDirectoryVendorBySlug(slug.toLowerCase());
  if (!listing) notFound();

  const here = `/vendors/${listing.slug}/claim`;
  const user = await getSessionUser();
  // Opening a link only previews the details. The owner submits the request from the editor.
  if (user?.emailVerified && !listing.claimedVendorId) redirect(`/vendor/profile?claim=${listing.slug}`);
  if (user?.emailVerified && (await getVendorForUser(user.id))?.id === listing.claimedVendorId) redirect('/vendor/profile');

  const place = placeLabel(listing.city, listing.state);

  if (user?.emailVerified && listing.claimedVendorId) {
    return (
      <AuthShell
        title="Someone already claimed this page"
        description="Another account asked to manage this business first. If that was not you or anyone on your team, write to us and we will sort it out."
        footer={
          <p>
            <a href={`mailto:legal@farmermarkets.app?subject=${encodeURIComponent(`Vendor page claim: ${listing.slug}`)}`} className={TEXT_LINK}>
              Email us
            </a>{' '}
            or{' '}
            <Link href={`/vendors/${listing.slug}`} className={TEXT_LINK}>
              go back to the page
            </Link>
          </p>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{listing.name}</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={`Claim ${listing.name}`}
      description="Takes about a minute. We email you a code, no password, and your details are filled in for you."
      footer={
        <p>
          Have a password?{' '}
          <Link href={`/sign-in?method=password&next=${encodeURIComponent(here)}`} className={TEXT_LINK}>
            Sign in with it
          </Link>
        </p>
      }
    >
      <div className="mb-5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{listing.name}</p>
        {place ? (
          <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {place}
          </p>
        ) : null}
        <ul className="mt-3 space-y-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          <li className="flex items-center gap-2">
            <Store aria-hidden="true" className="size-4 shrink-0 text-green-700 dark:text-green-400" />
            Update your description, photos and links
          </li>
          <li className="flex items-center gap-2">
            <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-green-700 dark:text-green-400" />
            Add the markets you sell at and what you are bringing
          </li>
        </ul>
      </div>
      <EmailCodeForm next={here} surface="claim" />
    </AuthShell>
  );
}
