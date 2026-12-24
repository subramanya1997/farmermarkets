import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer, MAX_PHOTOS_PER_MARKET, MAX_PHOTO_BYTES } from '@/lib/organizer';
import { PHOTO_FORMATS_LABEL } from '@/lib/photoTypes';
import { DAILY_MESSAGE_CAP } from '@/lib/messageRules';
import { DocPanel, PageHeader, TEXT_LINK } from '@/components/dashboard/DocBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Help',
  robots: { index: false, follow: false },
};

const PHOTO_MB = Math.round(MAX_PHOTO_BYTES / (1024 * 1024));

export default async function OrganizerHelpPage() {
  await requireOrganizer('/dashboard/help');

  return (
    <div className="mx-auto max-w-2xl space-y-7 [&>section:first-of-type]:border-t-0 [&>section:first-of-type]:pt-0">
      <PageHeader title="Help" />

      <DocPanel title="Claim a market" id="claiming">
        <p>
          <Link href="/dashboard/claim" className={TEXT_LINK}>Find your market</Link> and select your role.
          You can edit right away. Changes stay private until we approve your claim, usually within two business days.
          If the market has an owner, ask for an invite from Team.
        </p>
      </DocPanel>
      <DocPanel title="Review and publishing" id="review">
        <p>
          Publish makes routine edits public immediately. Names, locations and special dates need review.
          Some markets require review for every edit. Resubmitting replaces a pending update.
          We usually email a decision within two business days.
        </p>
      </DocPanel>
      <DocPanel title="Listing edits" id="changes">
        <p>Update hours, contact details, payment options, products, amenities and events in Listing. Contact us to change the city or state.</p>
      </DocPanel>
      <DocPanel title="Photos" id="photos">
        <p>
          Upload up to {MAX_PHOTOS_PER_MARKET} photos per market ({PHOTO_FORMATS_LABEL}, {PHOTO_MB} MB each).
          Use only photos you own or have permission to share. Check review status in Photos.
        </p>
      </DocPanel>
      <DocPanel title="Shopper updates" id="updates">
        <p>Schedule a notice on your market page from Listing. It appears without review for the dates you choose. You can edit or withdraw it anytime.</p>
      </DocPanel>
      <DocPanel title="Vendor applications" id="vendors">
        <p>
          In Vendors, set up the season, form and document checklist. Publish the form and share its link.
          Review applications there to approve, wait-list or decline. Vendors receive your decision and note by email.
        </p>
      </DocPanel>
      <DocPanel title="Vendor messages" id="messages">
        <p>
          Choose recipients in Messages, preview and send. Replies go to your sign-in email.
          Each market can send {DAILY_MESSAGE_CAP} messages a day. Vendors who turn off emails still see messages in their dashboard.
        </p>
      </DocPanel>
      <DocPanel title="Website badge" id="badge">
        <p>Copy the badge HTML from your market page into your website to link visitors to hours and directions.</p>
      </DocPanel>
      <DocPanel title="Get in touch" id="contact">
        <p>
          <Link href="/for-market-operators" className={TEXT_LINK}>Contact us</Link> with your market name and sign-in email.
        </p>
      </DocPanel>
    </div>
  );
}
