import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { claimedListingFor } from '@/lib/directoryClaims';
import { getDirectoryVendorBySlug } from '@/lib/directoryVendors';
import { listingMatch } from '@/lib/vendorAutofill';
import { requireOrganizer } from '@/lib/organizer';
import { MAX_VENDOR_PHOTOS, MAX_VENDOR_PHOTO_BYTES, VENDOR_PHOTO_CONTENT_TYPES } from '@/lib/vendorProfile';
import type { VendorOverview } from '@/lib/vendors';
import { Callout, LINK, NoteFrom } from '@/components/vendor/bits';
import { ProfileEditor } from '@/components/vendor/ProfileEditor';
import { cachedVendorOverview } from '../_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your vendor profile',
  robots: { index: false, follow: false },
};

export default async function VendorProfilePage({ searchParams }: { searchParams: Promise<{ claim?: string }> }) {
  const user = await requireOrganizer('/vendor/profile');
  const overview = await cachedVendorOverview(user);
  const { claim } = await searchParams;
  const existing = overview.vendorId ? await claimedListingFor(overview.vendorId, overview.requestedListingId) : null;
  const candidate = typeof claim === 'string' && !existing && !overview.suspended ? await getDirectoryVendorBySlug(claim) : null;
  const match = candidate && !candidate.claimedVendorId ? listingMatch(candidate) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Your profile</h1>
      <nav aria-label="Profile sections" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a href="#about" className={LINK}>About</a>
        <a href="#location" className={LINK}>Location</a>
        <a href="#photos" className={LINK}>Photos</a>
        <a href="#contact" className={LINK}>Contact</a>
      </nav>
      <ProfileState overview={overview} />
      {claim && !match && existing?.slug !== claim && (
        <Callout tone="problem" title="This listing can’t be added">
          {existing ? 'Your profile already has a listing selected.' : 'This listing is unavailable. You can still update your profile.'}
        </Callout>
      )}
      <ProfileEditor
        key={match?.slug ?? existing?.slug ?? 'new'}
        match={match}
        existing={existing}
        linked={!!existing && !overview.requestedListingId}
        initial={overview.draft}
        hasLive={overview.live !== null}
        canSendUnchanged={overview.state === 'draft'}
        limits={{ maxPhotos: MAX_VENDOR_PHOTOS, maxPhotoBytes: MAX_VENDOR_PHOTO_BYTES, photoTypes: VENDOR_PHOTO_CONTENT_TYPES }}
      />
    </div>
  );
}

function PublicLink({ href }: { href: string }) {
  return (
    <Link href={href} target="_blank" rel="noopener" className={`${LINK} inline-flex items-center gap-1`}>
      View your page
      <ArrowUpRight aria-hidden="true" className="size-3.5" />
      <span className="sr-only">(opens in a new tab)</span>
    </Link>
  );
}

function ProfileState({ overview }: { overview: VendorOverview }) {
  const { state, live, publicPath, reviewNote, suspended } = overview;
  if (suspended) {
    return (
      <Callout tone="problem" title="Your public page is taken down">
        You can still edit and send changes. If you think this is a mistake, reply to the email we sent you.
      </Callout>
    );
  }
  switch (state) {
    case 'none':
      return (
        <Callout title="Tell shoppers who you are">
          We review new profiles before they go live.
        </Callout>
      );
    case 'draft':
      return (
        <Callout title="Not sent yet">
          Submit for review when you’re ready.
        </Callout>
      );
    case 'pending':
      return live ? (
        <Callout tone="waiting" title="Your changes are waiting for review">
          Your live page stays up as it is until we approve them. {publicPath ? <PublicLink href={publicPath} /> : null}
        </Callout>
      ) : (
        <Callout tone="waiting" title="Waiting for review">
          New edits replace the version in review.
        </Callout>
      );
    case 'approved':
      return (
        <Callout tone="success" title="Your profile is live">
          {publicPath ? <PublicLink href={publicPath} /> : null}
        </Callout>
      );
    case 'rejected':
      return (
        <div className="space-y-2 border-l-2 border-amber-500 pl-3 text-sm text-amber-950 dark:text-amber-100">
          <p className="font-medium">{live ? 'Your last changes were not approved' : 'Your profile needs a fix before it can go live'}</p>
          {reviewNote ? <NoteFrom who="Note from our team">{reviewNote}</NoteFrom> : <p>Check the details below and send it again.</p>}
          {live ? <p>Your live page is unchanged. {publicPath ? <PublicLink href={publicPath} /> : null}</p> : null}
        </div>
      );
  }
}
