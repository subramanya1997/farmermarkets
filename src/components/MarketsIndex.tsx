import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BrowseByState } from '@/components/BrowseByState';
import { BrowseByTopic } from '@/components/BrowseByTopic';
import { MarketsExplorer } from '@/components/MarketsExplorer';
import { MarketsPagination } from '@/components/MarketsPagination';
import { MarketSummaryCard } from '@/components/MarketSummaryCard';
import { photoSpan } from '@/lib/marketCard';
import { INDEX_NAME, MARKETS_PER_PAGE, getMarketsPage, marketsPagePath } from '@/lib/marketsIndex';
import { getStateHubSummaries } from '@/lib/statePage';
import { getTopicSummaries } from '@/lib/topicPage';
import { explorerInitial, type ExplorerView } from '@/lib/explorerInitial';
import { absoluteUrl } from '@/lib/site';
import { SITE_FRAME } from "@/lib/ui";
import { jsonLdHtml } from "@/lib/jsonLd";

const DESCRIPTION =
  "Search farmers markets by town or name, then filter by market day, SNAP/EBT and card payment.";

/** Page 1's metadata, the same on every copy of it: they are all `/markets`. */
export const MARKETS_INDEX_METADATA: Metadata = {
  title: INDEX_NAME,
  description: DESCRIPTION,
  openGraph: {
    title: INDEX_NAME,
    description: DESCRIPTION,
    url: '/markets',
  },
  alternates: {
    canonical: '/markets',
  },
};

interface MarketsIndexProps {
  page: number;
  /** How page 1's explorer is rendered (src/lib/explorerInitial.ts). Pages 2+ have none. */
  view?: ExplorerView;
}

/**
 * The crawlable market index, shared by `/markets` (page 1) and
 * `/markets/page/[n]`.
 *
 * Page 1 leads with the interactive search/filter/map explorer, then the topic
 * chips and the state directory as its server-rendered crawl paths. Pages 2+
 * are plain link pages (48 market cards and pagination) for crawlers and no-JS
 * readers; they skip the topic and state blocks, which page 1 already carries.
 */
export async function MarketsIndex({ page, view }: MarketsIndexProps) {
  const result = await getMarketsPage(page);
  if (!result) {
    notFound();
  }

  const isFirst = result.page === 1;
  const [states, topics, initial] = isFirst
    ? await Promise.all([getStateHubSummaries(), getTopicSummaries(), view ? explorerInitial(view) : undefined])
    : [[], [], undefined];
  const firstIndex = (result.page - 1) * MARKETS_PER_PAGE + 1;
  const lastIndex = firstIndex + result.markets.length - 1;

  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: isFirst ? INDEX_NAME : `${INDEX_NAME} - Page ${result.page}`,
    url: absoluteUrl(marketsPagePath(result.page)),
    numberOfItems: result.total,
    mainEntity: {
      '@type': 'ItemList',
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      numberOfItems: result.markets.length,
      itemListElement: result.markets.map((market, index) => ({
        '@type': 'ListItem',
        position: firstIndex + index,
        url: absoluteUrl(`/markets/${market.slug}`),
        name: market.name,
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdHtml(collectionSchema) }}
      />
      <div className="min-h-[calc(100vh-4rem)]">
        {isFirst ? (
          <>
            <section className="w-full bg-gradient-to-b from-green-50 to-white pt-6 pb-2 dark:from-green-900/20 dark:to-zinc-900">
              <div className={SITE_FRAME}>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{INDEX_NAME}</h1>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
                  {result.total.toLocaleString()} markets with hours and SNAP/EBT.
                </p>
              </div>
            </section>
            <MarketsExplorer initial={initial} />
            <BrowseByTopic topics={topics} />
            <BrowseByState states={states} near={view?.kind === 'ranked' ? view.location?.state : undefined} />
          </>
        ) : (
          <section className="w-full py-8">
            <div className={SITE_FRAME}>
              <div className="mb-5">
                <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{INDEX_NAME}</h1>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Page {result.page.toLocaleString()} of {result.totalPages.toLocaleString()}
                  <span aria-hidden="true"> &middot; </span>
                  {firstIndex.toLocaleString()}-{lastIndex.toLocaleString()} of{' '}
                  {result.total.toLocaleString()}, A to Z
                </p>
              </div>
              <ul className="grid grid-flow-row-dense grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                {result.markets.map((market) => (
                  <li key={market.id} className={photoSpan(market, 'sm:col-span-2')}>
                    <MarketSummaryCard market={market} />
                  </li>
                ))}
              </ul>
              <MarketsPagination page={result.page} totalPages={result.totalPages} />
            </div>
          </section>
        )}
      </div>
    </>
  );
}
