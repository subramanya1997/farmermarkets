/**
 * The one list of URLs the sitemap index and its chunks are built from.
 *
 * Two rules drive everything here:
 *
 *  1. **No fetch-time dates.** Google's trust in `lastmod` is binary — a
 *     domain caught bumping it on every crawl has the signal ignored site-wide
 *     — and the old sitemap stamped `new Date()` onto every non-market entry
 *     on every request. A market's `lastmod` is its own `last_updated`; a city
 *     or state hub's is the newest `last_updated` among the markets it lists;
 *     a page with no truthful date (the static pages, the paginated index)
 *     carries **no** `lastmod` at all. Two fetches minutes apart are therefore
 *     byte-identical.
 *  2. **Only canonical URLs.** The retired `/markets/state/{state}` URLs are
 *     308s now and are deliberately absent.
 *
 * `changefreq` and `priority` are dropped rather than rationalized: Google has
 * said for years that it ignores both, and the old file had them inverted
 * (static pages 1.0, market pages 0.8) anyway.
 *
 * Photos ride along as `<image:image>` entries: a market page lists the
 * organizer photos its gallery shows, a blog post its cover photograph. Only
 * `image:loc` is written; Google stopped reading the caption, title and
 * licence tags in 2022.
 *
 * The organizer layer (approved edits and photos, in Postgres) is applied per
 * chunk read, not baked into the per-process URL list: the dataset only
 * changes on deploy, an approval can land any time. A market's `lastmod` is
 * then the newer of its `last_updated` and its last approval, the same rule
 * its JSON-LD `dateModified` follows (`marketDateModified`).
 */

import 'server-only';
import { getAllPosts, blogPath } from './blog';
import { getMarkets } from './data';
import { getGeoIndex, getMarketPlacements } from './geoIndex';
import { getTotalMarketPages, marketsPagePath } from './marketsIndex';
import { cityPath } from './cityPage';
import { statePath } from './statePage';
import { getTopicSitemapEntries } from './topicPage';
import { newerInstant, toIsoInstant } from './dates';
import { getPublishedLayers } from './marketOverrides';
import { shownMarketPhotos } from './marketPhotos';
import { SITE_URL } from './site';
import { isMarketAlias } from './marketAliases';
import { isMarketIndexable } from './marketIndexing';
import { getPublishedVendors } from './vendorLayer';
import { countIndexableDirectoryVendors, getDirectoryStateSummaries, getIndexableDirectoryVendors } from './directoryVendors';

/**
 * URLs per chunk. The sitemap protocol caps a file at 50,000 URLs / 50 MB;
 * 5,000 keeps each chunk small enough to re-fetch cheaply and gives the whole
 * 13.9k-URL directory three files.
 */
export const SITEMAP_CHUNK_SIZE = 5000;

export interface SitemapEntry {
  /** Absolute URL on the canonical host. */
  url: string;
  /** ISO-8601 instant, or undefined when no truthful date exists. */
  lastModified?: string;
  /** Absolute URLs of the photos the page shows, for `<image:image>`. */
  images?: string[];
  /** The market a market page shows, so its organizer layer can be applied. */
  marketId?: string;
  /** A bare listing: listed only when an organizer layer exists for `marketId`. */
  needsOrganizer?: boolean;
}

function newer(left: string | undefined, right: string | undefined): string | undefined {
  if (!left) return right;
  if (!right) return left;
  return left >= right ? left : right;
}

let entriesPromise: Promise<SitemapEntry[]> | null = null;

/**
 * Published vendor pages, sorted by slug so the order never depends on the
 * database. An unreachable database means no vendor entries, never a broken
 * sitemap. `lastmod` is the date an admin last approved the profile: the
 * only time a vendor page's copy changes.
 */
async function vendorEntries(absolute: (path: string) => string): Promise<SitemapEntry[]> {
  try {
    const { bySlug } = await getPublishedVendors();
    return [...bySlug.values()]
      .sort((left, right) => (left.slug < right.slug ? -1 : left.slug > right.slug ? 1 : 0))
      .map((vendor) => ({
        url: absolute(`/vendors/${vendor.slug}`),
        lastModified: toIsoInstant(vendor.updatedAt),
      }));
  } catch (error) {
    console.error('Sitemap: vendor pages unavailable:', error);
    return [];
  }
}

async function buildEntries(): Promise<SitemapEntry[]> {
  // The placement map is read once, not once per market: in a route handler
  // every geo-index read queries the database for bot-created markets, and
  // 9,000 of those in a row ran the sitemap past the function time limit.
  const [markets, geoIndex, totalPages, topics, placements] = await Promise.all([
    getMarkets(),
    getGeoIndex(),
    getTotalMarketPages(),
    getTopicSitemapEntries(),
    getMarketPlacements(),
  ]);

  // One pass over the dataset fills in both derived date sets: `lastmod` for
  // each city page and for each state hub is the newest date among the markets
  // that page lists, which is the only honest date those pages have.
  const marketDates = new Map<string, string>();
  const cityDates = new Map<string, string>();
  const stateDates = new Map<string, string>();

  for (const market of markets) {
    if (!market.slug) continue;
    const date = toIsoInstant(market.last_updated);
    if (date) marketDates.set(market.slug, date);

    const placement = placements.get(market.slug.trim());
    if (!placement || !date) continue;

    const cityKey = `${placement.state.slug}/${placement.city.slug}`;
    cityDates.set(cityKey, newer(cityDates.get(cityKey), date) as string);
    stateDates.set(placement.state.slug, newer(stateDates.get(placement.state.slug), date) as string);
  }

  const absolute = (path: string) => new URL(path, SITE_URL).toString();

  // Static pages carry no `lastmod`: nothing in the repo records when their
  // copy last changed, and inventing a date is exactly the pattern that costs
  // a domain its lastmod trust.
  const staticEntries: SitemapEntry[] = [
    '/',
    '/markets',
    '/about',
    '/about-the-data',
    '/for-market-operators',
    '/for-vendors',
    '/privacy',
    '/terms',
  ].map((path) => ({ url: absolute(path) }));

  // Blog posts carry a truthful `lastmod`: their dates live in the post
  // definitions themselves, so they only change when the copy does. The index
  // takes the newest of them, the same policy the topic pages use.
  const posts = getAllPosts();
  const postEntries: SitemapEntry[] = posts.map((post) => ({
    url: absolute(blogPath(post.slug)),
    lastModified: toIsoInstant(post.updatedAt ?? post.publishedAt),
    ...(post.photo ? { images: [absolute(post.photo.src)] } : {}),
  }));
  const blogIndexEntry: SitemapEntry = {
    url: absolute('/blog'),
    lastModified: postEntries.reduce<string | undefined>(
      (newest, entry) => newer(newest, entry.lastModified),
      undefined
    ),
  };

  // `/markets` itself is already in `staticEntries`, so pages start at 2.
  const indexEntries: SitemapEntry[] = Array.from(
    { length: Math.max(0, totalPages - 1) },
    (_unused, offset) => ({ url: absolute(marketsPagePath(offset + 2)) })
  );

  // The topic pages carry a real `lastmod`: the newest `last_updated` among
  // the markets each one lists, the same policy the city and state pages use.
  const topicEntries: SitemapEntry[] = topics.map((topic) => ({
    url: absolute(topic.path),
    lastModified: topic.lastModified,
  }));

  // A state hub where no market resolved to a city is `noindex`
  // (`src/lib/statePage.ts`); submitting it here would only earn an "Excluded
  // by noindex" report in Search Console. Every other URL the sitemap lists is
  // indexable, and it must stay that way.
  const stateEntries: SitemapEntry[] = geoIndex.states
    .filter((state) => state.city_count > 0)
    .map((state) => ({
      url: absolute(statePath(state.slug)),
      lastModified: stateDates.get(state.slug),
    }));

  const cityEntries: SitemapEntry[] = geoIndex.states.flatMap((state) =>
    state.cities.map((city) => ({
      url: absolute(cityPath(state.slug, city.slug)),
      lastModified: cityDates.get(`${state.slug}/${city.slug}`),
    }))
  );

  // An alias record's page is canonicalized to its main listing (see
  // src/lib/marketAliases.ts), so submitting it would be a contradiction.
  const marketEntries: SitemapEntry[] = markets
    .filter((market) => Boolean(market.slug) && !isMarketAlias(market.id))
    .map((market) => ({
      url: absolute(`/markets/${market.slug}`),
      lastModified: marketDates.get(market.slug),
      marketId: String(market.id),
      // The page is `noindex` unless an organizer has since claimed it, which
      // only the per-chunk layer read below can tell.
      ...(isMarketIndexable(market) ? {} : { needsOrganizer: true }),
    }));

  const [vendorPageEntries, vendorHubEntries] = await Promise.all([vendorEntries(absolute), directoryHubEntries(absolute)]);

  // Shallowest first, so chunk 0 holds the pages that matter most if a crawler
  // only ever reads one of them.
  return [
    ...staticEntries,
    blogIndexEntry,
    ...postEntries,
    ...topicEntries,
    ...indexEntries,
    ...stateEntries,
    ...cityEntries,
    ...marketEntries,
    ...vendorHubEntries,
    ...vendorPageEntries,
  ];
}

/** Every canonical URL on the site, in a stable order. Built once per process. */
export function getSitemapEntries(): Promise<SitemapEntry[]> {
  if (!entriesPromise) {
    entriesPromise = buildEntries().catch((error) => {
      entriesPromise = null;
      throw error;
    });
  }
  return entriesPromise;
}

/** Chunks holding the in-memory entries above. */
async function mainChunkCount(): Promise<number> {
  const entries = await getSitemapEntries();
  return Math.max(1, Math.ceil(entries.length / SITEMAP_CHUNK_SIZE));
}

/**
 * How many chunk files the index references: the site's own pages, then
 * imported vendor listings (src/lib/directoryVendors.ts) in chunks of their
 * own, paged from the database. Only listings rich enough to index are
 * listed, the same rule their pages use for noindex.
 */
export async function getSitemapChunkCount(): Promise<number> {
  const [main, listings] = await Promise.all([mainChunkCount(), countIndexableDirectoryVendors()]);
  return main + Math.ceil(listings / SITEMAP_CHUNK_SIZE);
}

async function directoryChunk(index: number): Promise<SitemapEntry[]> {
  const rows = await getIndexableDirectoryVendors(index * SITEMAP_CHUNK_SIZE, SITEMAP_CHUNK_SIZE);
  return rows.map((row) => ({
    url: new URL(`/vendors/${row.slug}`, SITE_URL).toString(),
    lastModified: toIsoInstant(row.updatedAt),
    ...(row.cover && /^https:\/\//.test(row.cover) ? { images: [row.cover] } : {}),
  }));
}

/**
 * The vendor index and its state pages, listed while the directory has
 * indexable listings. They ride in the main chunks: appended to the first
 * vendor chunk they pushed it past `SITEMAP_CHUNK_SIZE`.
 */
async function directoryHubEntries(absolute: (path: string) => string): Promise<SitemapEntry[]> {
  try {
    if ((await countIndexableDirectoryVendors()) === 0) return [];
    const states = await getDirectoryStateSummaries();
    return [{ url: absolute('/vendors') }, ...states.map((state) => ({ url: absolute(state.href) }))];
  } catch (error) {
    console.error('Sitemap: vendor hub pages unavailable:', error);
    return [];
  }
}

/**
 * The entries in one chunk (empty for an out-of-range id), with each market
 * page's organizer photos and approval date applied.
 */
export async function getSitemapChunk(id: number): Promise<SitemapEntry[]> {
  const entries = await getSitemapEntries();
  if (!Number.isInteger(id) || id < 0) return [];
  const main = await mainChunkCount();
  if (id >= main) return directoryChunk(id - main);
  const chunk = entries.slice(id * SITEMAP_CHUNK_SIZE, (id + 1) * SITEMAP_CHUNK_SIZE);

  // No database (local builds without one) means no layers: plain entries.
  let layers: Awaited<ReturnType<typeof getPublishedLayers>>;
  try {
    layers = await getPublishedLayers();
  } catch (error) {
    console.error('Sitemap: could not load organizer layers:', error);
    return chunk.filter((entry) => !entry.needsOrganizer);
  }

  // Every URL the sitemap lists is indexable: a bare listing
  // (src/lib/marketIndexing.ts) is listed only once an organizer has claimed it.
  const listed = chunk.filter((entry) => !entry.needsOrganizer || (entry.marketId && layers.has(entry.marketId)));
  if (!layers.size) return listed;

  return listed.map((entry) => {
    const layer = entry.marketId ? layers.get(entry.marketId) : undefined;
    if (!layer) return entry;
    const images = shownMarketPhotos(layer.photos)
      .map((photo) => photo.url)
      .filter((url) => /^https:\/\//.test(url));
    return {
      ...entry,
      lastModified: newerInstant(entry.lastModified, toIsoInstant(layer.changedAt)),
      ...(images.length ? { images } : {}),
    };
  });
}

/** Path of one chunk, as Next's `generateSitemaps` publishes it. */
export function sitemapChunkPath(id: number): string {
  return `/sitemap/${id}.xml`;
}
