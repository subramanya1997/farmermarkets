import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { searchVendorsAndProducts } from '@/lib/vendorSearch';
import { ProductCodeIcon } from '@/components/ProductIcon';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { SITE_FRAME } from '@/lib/ui';

export const revalidate = 3600; // 1 hour

interface SearchParams {
  q?: string;
  page?: string;
}

interface PageProps {
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await props.searchParams;
  const query = params.q || '';
  const title = query ? `Search results for "${query}" | Vendors` : 'Search vendors and products';
  const description = query
    ? `Find farmers market vendors selling ${query}`
    : 'Search farms, bakers, and makers by product or category';

  return {
    title,
    description,
    robots: query ? 'noindex, follow' : 'index, follow',
  };
}

export default async function VendorSearchPage(props: PageProps) {
  const params = await props.searchParams;
  const query = params.q || '';
  const page = parseInt(params.page || '1', 10);
  const resultsPerPage = 20;
  const offset = (page - 1) * resultsPerPage;

  const searchResults = query.length >= 2 
    ? await searchVendorsAndProducts({ query, limit: resultsPerPage, offset })
    : { results: [], total: 0, hasMore: false };

  return (
    <>
      <section className="w-full bg-gradient-to-b from-green-50 to-white pt-6 pb-4 dark:from-green-900/20 dark:to-zinc-900">
        <div className={SITE_FRAME}>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Search vendors and products</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
            Find farms, bakers, and makers by what they sell, and see which markets they attend.
          </p>
        </div>
      </section>

      <section className="w-full border-b border-zinc-200 bg-white py-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className={SITE_FRAME}>
          <form method="get" action="/vendors/search" className="max-w-2xl">
            <label htmlFor="search-input" className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Search by product or category
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input
                  id="search-input"
                  type="search"
                  name="q"
                  defaultValue={query}
                  placeholder="e.g. tomatoes, olive oil, baked goods..."
                  className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-2.5 pl-10 text-base text-zinc-900 placeholder-zinc-500 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder-zinc-400"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-green-600 px-6 py-2.5 font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 dark:bg-green-700 dark:hover:bg-green-600"
              >
                Search
              </button>
            </div>
          </form>

          {query && (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
              {searchResults.total === 0 ? (
                <>No results found for &ldquo;{query}&rdquo;</>
              ) : (
                <>
                  {searchResults.total} {searchResults.total === 1 ? 'vendor' : 'vendors'} selling or matching &ldquo;{query}&rdquo;
                </>
              )}
            </p>
          )}
        </div>
      </section>

      {query && searchResults.results.length > 0 && (
        <section className="w-full bg-white py-8 dark:bg-zinc-900">
          <div className={SITE_FRAME}>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.results.map((vendor) => (
                <article
                  key={vendor.slug}
                  className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {vendor.cover && (
                    <div className="relative aspect-[16/9] overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                      <Image
                        src={vendor.cover.url}
                        alt={vendor.cover.alt || ''}
                        fill
                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4">
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                      <Link href={`/vendors/${vendor.slug}`} className="hover:text-green-700 hover:underline dark:hover:text-green-400">
                        {vendor.name}
                      </Link>
                    </h2>

                    {vendor.productCodes.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {vendor.productCodes.slice(0, 4).map((code) => (
                          <li
                            key={code}
                            className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700 dark:bg-green-950/50 dark:text-green-400"
                          >
                            <ProductCodeIcon code={code} className="size-3" />
                            {PRODUCT_LABELS[code]}
                          </li>
                        ))}
                        {vendor.productCodes.length > 4 && (
                          <li className="inline-flex items-center rounded-full bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                            +{vendor.productCodes.length - 4} more
                          </li>
                        )}
                      </ul>
                    )}

                    {vendor.products.length > 0 && (
                      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                        {vendor.products.slice(0, 3).join(', ')}
                        {vendor.products.length > 3 && '...'}
                      </p>
                    )}

                    {vendor.markets.length > 0 && (
                      <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          At {vendor.markets.length} {vendor.markets.length === 1 ? 'market' : 'markets'}:
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {vendor.markets.slice(0, 3).map((market) => (
                            <li key={market.id}>
                              <Link href={`/markets/${market.slug}`} className="text-sm text-green-700 hover:underline dark:text-green-400">
                                {market.name}
                                {market.city && market.state && (
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    {' '}
                                    · {market.city}, {market.state}
                                  </span>
                                )}
                              </Link>
                            </li>
                          ))}
                          {vendor.markets.length > 3 && (
                            <li className="text-xs text-zinc-500 dark:text-zinc-400">+{vendor.markets.length - 3} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {searchResults.hasMore && (
              <div className="mt-8 flex justify-center">
                <Link
                  href={`/vendors/search?q=${encodeURIComponent(query)}&page=${page + 1}`}
                  className="rounded-lg bg-green-600 px-6 py-2.5 font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 dark:bg-green-700 dark:hover:bg-green-600"
                >
                  Load more
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      {!query && (
        <section className="w-full bg-zinc-50 py-12 dark:bg-zinc-900/50">
          <div className={SITE_FRAME}>
            <h2 className="text-xl font-semibold text-zinc-900 dark:text-white">Popular searches</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {['tomatoes', 'honey', 'baked goods', 'olive oil', 'eggs', 'cheese', 'flowers', 'herbs'].map((term) => (
                <Link
                  key={term}
                  href={`/vendors/search?q=${encodeURIComponent(term)}`}
                  className="rounded-full bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-green-50 hover:text-green-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-green-950/50 dark:hover:text-green-400"
                >
                  {term}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
