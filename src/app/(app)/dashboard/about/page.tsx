import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { DocPanel, PageHeader, TEXT_LINK } from '@/components/dashboard/DocBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'About Farmer Markets',
  robots: { index: false, follow: false },
};

export default async function OrganizerAboutPage() {
  await requireOrganizer('/dashboard/about');

  return (
    <div className="mx-auto max-w-2xl space-y-7 [&>section:first-of-type]:border-t-0 [&>section:first-of-type]:pt-0">
      <PageHeader title="About Farmer Markets" />

      <DocPanel title="Farmer Markets">
        <p>Shoppers use our independent directory to find local markets, check hours and see accepted payments. Listings are free to manage.</p>
      </DocPanel>
      <DocPanel title="Listing sources">
        <p>
          Most listings come from the USDA Local Food Portal and government open data. Farmer Markets is independent of these agencies.{' '}
          <Link href="/about-the-data" className={TEXT_LINK}>View sources and refresh dates</Link>
        </p>
      </DocPanel>
      <DocPanel title="Organizer updates">
        <p>
          Your published edits stay in place when we refresh the source data.{' '}
          <Link href="/dashboard/help#changes" className={TEXT_LINK}>What you can change</Link>
        </p>
      </DocPanel>
    </div>
  );
}
