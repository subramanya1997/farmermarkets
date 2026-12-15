import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Search } from 'lucide-react';
import { VendorsExplorer } from '@/components/VendorsExplorer';
import { VendorStateList } from '@/components/VendorStateList';
import { countListedDirectoryVendors, getDirectoryStateSummaries } from '@/lib/directoryVendors';
import { jsonLdHtml } from '@/lib/jsonLd';
import { absoluteUrl } from '@/lib/site';
import { SITE_FRAME } from '@/lib/ui';

const TITLE = 'Farmers market vendors';
const DESCRIPTION = 'Search farms, bakers and makers who sell at farmers markets by name, town or product, see who is closest to you, and browse them on a map.';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/vendors' },
  alternates: { canonical: '/vendors' },
};

export default async function VendorsIndexPage() {
  const [states, total] = await Promise.all([getDirectoryStateSummaries(), countListedDirectoryVendors()]);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: TITLE,
    url: absoluteUrl('/vendors'),
    description: DESCRIPTION,
    numberOfItems: total,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(schema) }} />
      <section className="w-full bg-gradient-to-b from-green-50 to-white pt-6 pb-4 dark:from-green-900/20 dark:to-zinc-900">
        <div className={SITE_FRAME}>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{TITLE}</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
            {total > 0 ? `${total.toLocaleString()} farms, bakers and makers` : 'Farms, bakers and makers'} who sell at farmers markets. See what
            they grow and make, when it is in season, and the markets near them.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link
              href="/vendors/search"
              className="inline-flex items-center gap-1 text-sm font-medium text-green-700 underline-offset-2 hover:underline dark:text-green-400"
            >
              <Search aria-hidden="true" className="size-4" />
              Search by product or category
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <Link
              href="/for-vendors"
              className="inline-flex items-center gap-1 text-sm font-medium text-green-700 underline-offset-2 hover:underline dark:text-green-400"
            >
              Sell at markets? Get your own page
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <VendorsExplorer />

      <VendorStateList states={states} />
    </>
  );
}
