import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { VendorGrid } from '@/components/VendorCard';
import { VendorStateList } from '@/components/VendorStateList';
import { countListedDirectoryVendors, getDirectoryStateSummaries, getFeaturedDirectoryVendors } from '@/lib/directoryVendors';
import { jsonLdHtml } from '@/lib/jsonLd';
import { absoluteUrl } from '@/lib/site';
import { SITE_FRAME } from '@/lib/ui';

const TITLE = 'Farmers market vendors';
const DESCRIPTION = 'Farms, bakers and makers who sell at farmers markets: what they grow and make, when it is in season, and where to find them.';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/vendors' },
  alternates: { canonical: '/vendors' },
};

export default async function VendorsIndexPage() {
  const [featured, states, total] = await Promise.all([getFeaturedDirectoryVendors(24), getDirectoryStateSummaries(), countListedDirectoryVendors()]);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: TITLE,
    url: absoluteUrl('/vendors'),
    description: DESCRIPTION,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: featured.length,
      itemListElement: featured.map((vendor, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: absoluteUrl(`/vendors/${vendor.slug}`),
        name: vendor.name,
      })),
    },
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
          <Link
            href="/for-vendors"
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-green-700 underline-offset-2 hover:underline dark:text-green-400"
          >
            Sell at markets? Get your own page
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>

      {featured.length > 0 && (
        <section aria-labelledby="featured-vendors-heading" className="w-full py-8">
          <div className={SITE_FRAME}>
            <h2 id="featured-vendors-heading" className="mb-4 text-xl font-bold tracking-tight sm:text-2xl">
              Vendors to meet
            </h2>
            <VendorGrid vendors={featured} />
          </div>
        </section>
      )}

      <VendorStateList states={states} />
    </>
  );
}
