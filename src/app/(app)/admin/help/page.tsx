import type { Metadata } from 'next';
import Link from 'next/link';
import { MAX_PHOTOS_PER_MARKET, MAX_PHOTO_BYTES, requireAdmin } from '@/lib/organizer';
import { DocList, DocPanel, PageHeader, TEXT_LINK } from '@/components/dashboard/DocBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin help',
  robots: { index: false, follow: false },
};

const PHOTO_MB = Math.round(MAX_PHOTO_BYTES / (1024 * 1024));

export default async function AdminHelpPage() {
  await requireAdmin();

  return (
    <div className="mx-auto max-w-2xl space-y-7">
      <PageHeader title="Help" />

      <DocPanel title="Review">
        <p>
          Review requests in the{' '}
          <Link href="/admin/review" className={TEXT_LINK}>
            review queue
          </Link>
          . Admins get an email for new claims and updates.
        </p>
        <DocList>
          <li>
            <strong>Claims.</strong> Approval grants manager access. The organizer receives your decision and note by email.
            Review claims without photos or edits directly in the queue.
          </li>
          <li>
            <strong>Listing updates.</strong> Compare each section. Approval refreshes market, city and state pages.
            The organizer receives your decision by email.
          </li>
          <li>
            <strong>Photos.</strong> Approve or reject each one, or approve them all at once. Organizers are not emailed about photos.
          </li>
          <li>
            <strong>Older contact form claims.</strong> Requests sent before accounts existed. Reply by email, then mark
            each one handled.
          </li>
        </DocList>
      </DocPanel>

      <DocPanel title="Editing a market yourself">
        <p>
          Open any market from{' '}
          <Link href="/admin/markets" className={TEXT_LINK}>
            Markets
          </Link>
          . It is the organizers&apos; editor plus the name, street address, ZIP, location note, map pin and the option
          to hide the map.
        </p>
        <DocList>
          <li>Your edits publish immediately, with no review, and leave an approved entry in the market&apos;s history.</li>
          <li>City and state cannot be changed, because they decide which city page lists the market.</li>
          <li>
            Bulk views (the full market list, day and topic pages, near me, the sitemap and llms.txt) read the dataset
            directly and pick up edits at the next deploy.
          </li>
        </DocList>
      </DocPanel>

      <DocPanel title="Resetting to the original data">
        <p>
          &ldquo;Reset to original data&rdquo; removes one published section, so the listing falls back to what the source
          dataset says. Use it to undo an edit that should not have gone live.
        </p>
      </DocPanel>

      <DocPanel title="Managers">
        <DocList>
          <li>Several managers can share a market. Publishing follows its review setting.</li>
          <li>
            Add a manager by email on the market&apos;s admin page. They need an organizer account with a confirmed email
            first. Revoking removes their access straight away.
          </li>
          <li>
            A listing says it is kept up to date by the market organizer only while the market has a verified manager;
            otherwise the footer credits Farmer Markets.
          </li>
          <li>
            <Link href="/admin/organizers" className={TEXT_LINK}>
              Organizers
            </Link>{' '}
            lists every account with the markets it manages and its claims.
          </li>
        </DocList>
      </DocPanel>

      <DocPanel title="Photos">
        <DocList>
          <li>
            Organizers upload straight to Vercel Blob: up to {MAX_PHOTOS_PER_MARKET} per market, JPEG, PNG or WebP, up to{' '}
            {PHOTO_MB} MB each.
          </li>
          <li>New photos stay pending until you approve them. Rejected or removed photos are deleted from Blob.</li>
        </DocList>
      </DocPanel>

      <DocPanel title="Access and email">
        <p>
          Find admins, alert recipients and sender settings in{' '}
          <Link href="/admin/settings" className={TEXT_LINK}>
            Settings
          </Link>
          .
        </p>
      </DocPanel>
    </div>
  );
}
