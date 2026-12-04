import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { MarketsPagination } from '@/components/MarketsPagination';
import { VendorGrid } from '@/components/VendorCard';
import {
  VENDORS_PER_PAGE,
  directoryStatePath,
  getDirectoryStateSummaries,
  getDirectoryVendorsInState,
  type DirectoryStateSummary,
} from '@/lib/directoryVendors';
import { jsonLdHtml } from '@/lib/jsonLd';
import { absoluteUrl } from '@/lib/site';
import { SITE_FRAME } from '@/lib/ui';

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return [];
}

interface Props {
  params: Promise<{ state: string; page?: string[] }>;
}

/** The state and page number, or null for anything that is not a real page. */
async function resolve(params: Props['params']): Promise<{ state: DirectoryStateSummary; page: number; totalPages: number } | null> {
  const { state: slug, page: rest } = await params;
  if (rest && (rest.length !== 1 || !/^[1-9]\d{0,3}$/.test(rest[0]) || rest[0] === '1')) return null;
  const page = rest ? Number(rest[0]) : 1;
  const state = (await getDirectoryStateSummaries()).find((s) => s.slug === slug);
  if (!state) return null;
  const totalPages = Math.max(1, Math.ceil(state.count / VENDORS_PER_PAGE));
  return page > totalPages ? null : { state, page, totalPages };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve(params);
  if (!found) return {};
  const { state, page } = found;
  const title = page > 1 ? `Farmers market vendors in ${state.name}, page ${page}` : `Farmers market vendors in ${state.name}`;
  const description = `${state.count.toLocaleString()} farms, bakers and makers in ${state.name} who sell at farmers markets: what they sell, when it is in season, and where to find them.`;
  const url = directoryStatePath(state.slug, page);
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url } };
}

export default async function VendorStatePage({ params }: Props) {
  const found = await resolve(params);
  if (!found) notFound();
  const { state, page, totalPages } = found;
  const vendors = await getDirectoryVendorsInState(state.code, page);
  if (!vendors.length) notFound();
  const first = (page - 1) * VENDORS_PER_PAGE + 1;

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Farmers market vendors in ${state.name}`,
    url: absoluteUrl(directoryStatePath(state.slug, page)),
    numberOfItems: state.count,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: vendors.length,
      itemListElement: vendors.map((vendor, index) => ({
        '@type': 'ListItem',
        position: first + index,
        url: absoluteUrl(`/vendors/${vendor.slug}`),
        name: vendor.name,
      })),
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(schema) }} />
      <section className="w-full bg-gradient-to-b from-green-50 to-white pt-4 pb-4 dark:from-green-900/20 dark:to-zinc-900">
        <div className={SITE_FRAME}>
          <Breadcrumbs items={[{ label: 'Vendors', href: '/vendors' }, { label: state.name, href: directoryStatePath(state.slug) }]} />
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Farmers market vendors in {state.name}</h1>
          <p className="mt-1 text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
            {state.count.toLocaleString()} farms, bakers and makers
            {totalPages > 1 && (
              <>
                <span aria-hidden="true"> &middot; </span>
                page {page.toLocaleString()} of {totalPages.toLocaleString()}
              </>
            )}
            . Those with photos and full listings come first.
          </p>
        </div>
      </section>
      <section className="w-full py-6">
        <div className={SITE_FRAME}>
          <VendorGrid vendors={vendors} />
          <MarketsPagination
            page={page}
            totalPages={totalPages}
            pathFor={(n) => directoryStatePath(state.slug, n)}
            label={`Vendors in ${state.name} pagination`}
          />
          <p className="pb-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
            <Link href="/vendors" className="font-medium text-green-700 hover:underline dark:text-green-400">
              All states
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
