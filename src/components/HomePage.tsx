import Link from "next/link";
import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { getMarketsPage } from "@/lib/marketsIndex";
import { getStateHubSummaries } from "@/lib/statePage";
import { MarketsExplorer } from "@/components/MarketsExplorer";
import { BrowseByState } from "@/components/BrowseByState";
import { BrowseByTopic } from "@/components/BrowseByTopic";
import { getTopicSummaries } from "@/lib/topicPage";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { DEFAULT_EXPLORER_VIEW, explorerInitial, type ExplorerView } from "@/lib/explorerInitial";
import { SITE_URL, absoluteUrl } from "@/lib/site";
import { SITE_FRAME } from "@/lib/ui";
import { jsonLdHtml } from "@/lib/jsonLd";

/** The homepage's own metadata, the same on every copy of it: they are all `/`. */
export const HOME_METADATA: Metadata = {
  alternates: {
    canonical: '/',
  },
  openGraph: {
    url: '/',
  },
};

/**
 * The homepage. `view` says how the explorer in it is rendered: for a place,
 * for no place in particular, or as an outline the browser fills in
 * (src/lib/explorerInitial.ts). The page at `/` and the per-place copies
 * under `/near/` all render this.
 */
export async function HomePage({ view }: { view: ExplorerView }) {
  let homeData;
  try {
    homeData = await Promise.all([
      getStateHubSummaries(),
      getMarketsPage(1),
      getTopicSummaries(),
      explorerInitial(view),
    ]);
  } catch (error) {
    console.error('Error fetching markets for homepage:', error);
    // A copy rendered for one place when its first reader arrives is kept for
    // a day. Failing leaves the last good copy where it is and keeps nothing.
    if (view !== DEFAULT_EXPLORER_VIEW) throw error;
    return (
      <div className="flex flex-col min-h-[calc(100vh-4rem)] items-center justify-center p-4">
        <h1 className="text-2xl font-bold text-red-600 mb-4">Temporarily Unavailable</h1>
        <p className="text-center max-w-md mb-6">
          We&apos;re experiencing some technical difficulties fetching market data.
          Please try again in a few moments.
        </p>
        <Link href="/">
          <Button>Refresh Page</Button>
        </Link>
      </div>
    );
  }

  const [states, indexPage, topics, initial] = homeData;
  const totalMarkets = indexPage?.total ?? 0;

  const websiteSchema = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Farmer Markets',
      description: 'Discover farmers markets and local-food places around the world',
      url: SITE_URL,
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${absoluteUrl('/markets')}?search={search_term_string}`
        },
        'query-input': 'required name=search_term_string'
      }
  };

  return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(websiteSchema) }}
        />
        <div className="flex flex-col min-h-[calc(100vh-4rem)]">
          {/* Compact hero: what the site is, in one line, then straight into
              the explorer. The topic pages get a crawlable row below the
              state hubs, as well as their footer links. */}
          <section className="relative w-full bg-gradient-to-b from-green-50 to-white py-6 dark:from-green-900/20 dark:to-zinc-950 sm:py-8">
            <div className={SITE_FRAME}>
              <div className="mx-auto flex max-w-3xl flex-col items-center gap-2 text-center">
                <h1 className="text-2xl font-bold tracking-tighter sm:text-3xl md:text-4xl">
                  Find Farmers Markets Near You
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
                  {totalMarkets > 0
                    ? `${totalMarkets.toLocaleString()} markets with hours and SNAP/EBT.`
                    : 'Markets with hours and SNAP/EBT.'}
                </p>
              </div>
            </div>
          </section>

          {/* The discovery experience, front and center: the same explorer as
              /markets (search, filters, nearest-first results from the
              reader's approximate location, and the grid/map toggle). */}
          <MarketsExplorer initial={initial} />

          {/* Every state hub, one crawlable hop from the homepage. */}
          <BrowseByState states={states} near={view.kind === 'ranked' ? view.location?.state : undefined} />

          {/* The topic pages one hop from the homepage, in the body rather
              than only in site-wide navigation. */}
          <BrowseByTopic topics={topics} />

          <section className="w-full bg-white py-10 dark:bg-zinc-900 sm:py-14">
            <div className={SITE_FRAME}>
              <NewsletterSignup source="home" variant="band" />
            </div>
          </section>
        </div>
      </>
  );
}
