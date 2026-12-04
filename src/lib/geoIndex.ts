/**
 * Typed, memoized reader for the committed geo index.
 *
 * `public/data/geo_index.json` is built offline by `scripts/build-geo-index.mjs`
 * (`npm run data:geo`) from the two market snapshots: every state written both
 * "NY" and "New York" collapsed into one entry, every city that could be
 * recovered from an address or from coordinates filled in, and every market
 * placed exactly once. Reading it here — rather than recomputing the grouping
 * during the build — keeps state and city page generation to a single 1.3 MB
 * parse per server process.
 *
 * Markets the listing bot created at runtime are placed on top of the file
 * (geoOverlay.ts), so a new market shows on its city and state pages without
 * a rebuild. Every reader here goes through that overlay.
 */

import 'server-only';
import { promises as fs } from 'fs';
import path from 'path';
import { placeAddedMarkets, type AddedPlacement } from './geoOverlay';

export interface GeoCity {
  /** Display name — the most common spelling in the source data. */
  name: string;
  /** Kebab-case, unique within its state. */
  slug: string;
  market_count: number;
  /** Slugs of the markets in this city, matching `FarmerMarket.slug`. */
  market_slugs: string[];
}

export interface GeoState {
  /** 2-letter US state / Canadian province code, or null for a country entry. */
  code: string | null;
  /** "New York", "Ontario", "France". */
  name: string;
  /** ISO country code the entry belongs to. */
  country_code: string;
  /** Kebab-case slug for the state URL. */
  slug: string;
  /** Markets in the state: every city plus `uncategorized_slugs`. */
  market_count: number;
  city_count: number;
  /** Ordered by market count descending, then name. */
  cities: GeoCity[];
  /** Markets whose state is known but whose city never resolved. */
  uncategorized_slugs: string[];
}

export interface GeoIndex {
  generated_at: string;
  /** Total records the index was built from, including `unresolved`. */
  market_count: number;
  /** Ordered by market count descending, then name. */
  states: GeoState[];
  /** Markets with no usable location at all. */
  unresolved: string[];
}

const GEO_INDEX_PATH = 'public/data/geo_index.json';

/**
 * Parsed once per server process, in the same shape as the market data layer:
 * a module-level promise that is dropped again on failure so the next caller
 * retries instead of being stuck with a broken index.
 */
let geoIndexPromise: Promise<GeoIndex> | null = null;

async function readGeoIndex(): Promise<GeoIndex> {
  const contents = await fs.readFile(path.join(process.cwd(), GEO_INDEX_PATH), 'utf8');
  const parsed = JSON.parse(contents) as GeoIndex;
  if (!Array.isArray(parsed?.states)) {
    throw new Error(`${GEO_INDEX_PATH} has no states array`);
  }
  return parsed;
}

function getBaseGeoIndex(): Promise<GeoIndex> {
  if (!geoIndexPromise) {
    geoIndexPromise = readGeoIndex().catch((error) => {
      geoIndexPromise = null;
      throw error;
    });
  }

  return geoIndexPromise;
}

/** Bot-created markets to place, or none when the database is not there. */
async function addedPlacements(): Promise<AddedPlacement[]> {
  try {
    const { listedBotMarketRecords } = await import('./botMarkets');
    return (await listedBotMarketRecords()).map((record) => ({
      slug: record.slug ?? '',
      city: record.location?.city,
      state: record.location?.state,
      countryCode: record.country_code,
    }));
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') console.error('Geo index: bot markets unavailable:', error);
    return [];
  }
}

/**
 * The overlaid index for the current set of added markets. Rebuilt only when
 * that set changes; the base index is used as is when there are none.
 */
let overlay: { key: string; index: GeoIndex } | null = null;

/** The whole index, with markets added at runtime placed in it. */
export async function getGeoIndex(): Promise<GeoIndex> {
  const [base, added] = await Promise.all([getBaseGeoIndex(), addedPlacements()]);
  if (added.length === 0) return base;
  const key = JSON.stringify(added);
  if (overlay?.key !== key) overlay = { key, index: placeAddedMarkets(base, added) };
  return overlay.index;
}

/** Lookups are derived once per index object, so they follow the overlay. */
const stateLookups = new WeakMap<GeoIndex, Map<string, GeoState>>();

/**
 * Lookup by state code *and* by slug, so a route can resolve both `ny` and
 * `new-york` to the same entry — which is what stops the two spellings in the
 * source data from becoming two pages. The hub itself only *serves* the slug
 * (the code 308s to it); the code lookup is what lets the retired
 * `/markets/state/{slug}` URLs find their target.
 */
async function getStateLookup(): Promise<Map<string, GeoState>> {
  const index = await getGeoIndex();
  let lookup = stateLookups.get(index);
  if (!lookup) {
    lookup = new Map<string, GeoState>();
    for (const state of index.states) {
      if (state.code) lookup.set(state.code.toLowerCase(), state);
      if (!lookup.has(state.slug)) lookup.set(state.slug, state);
    }
    stateLookups.set(index, lookup);
  }
  return lookup;
}

/** One state by its 2-letter code or its slug; null when it is not in the index. */
export async function getStateByCode(codeOrSlug: string): Promise<GeoState | null> {
  const key = codeOrSlug?.trim().toLowerCase();
  if (!key) return null;
  return (await getStateLookup()).get(key) ?? null;
}

/** One city within a state, by the state's code/slug and the city slug. */
export async function getCity(stateCode: string, citySlug: string): Promise<GeoCity | null> {
  const state = await getStateByCode(stateCode);
  if (!state) return null;
  const key = citySlug?.trim().toLowerCase();
  return state.cities.find((city) => city.slug === key) ?? null;
}

/** A market's place in the index: the state entry and the city inside it. */
export interface MarketPlacement {
  state: GeoState;
  city: GeoCity;
}

const placementLookups = new WeakMap<GeoIndex, Map<string, MarketPlacement>>();

/**
 * Reverse index: market slug → the city that holds it.
 *
 * The forward index lists market slugs per city, so answering "which city page
 * does this market belong on?" from it would mean scanning 4,870 cities on
 * every one of the 8,807 market pages. Inverting it once per index
 * (8,807 entries) turns that into a map lookup.
 */
async function getPlacementLookup(): Promise<Map<string, MarketPlacement>> {
  const index = await getGeoIndex();
  let lookup = placementLookups.get(index);
  if (!lookup) {
    lookup = new Map<string, MarketPlacement>();
    for (const state of index.states) {
      for (const city of state.cities) {
        for (const slug of city.market_slugs) {
          // A slug is placed exactly once by the builder; first write wins
          // if a data refresh ever breaks that invariant.
          if (!lookup.has(slug)) lookup.set(slug, { state, city });
        }
      }
    }
    placementLookups.set(index, lookup);
  }
  return lookup;
}

/**
 * The city page a market belongs on, or null for the ~2,200 records whose city
 * never resolved (`uncategorized_slugs`) and the ones with no location at all.
 */
/**
 * The whole slug → city map, for code that places every market in one pass
 * (the sitemap, the retired state URL tally). Outside a page render each
 * `getCityForMarketSlug` call re-reads the bot-created markets from the
 * database, so calling it once per market means thousands of queries: read
 * the map once and look slugs up in it instead.
 */
export function getMarketPlacements(): Promise<ReadonlyMap<string, MarketPlacement>> {
  return getPlacementLookup();
}

export async function getCityForMarketSlug(slug: string): Promise<MarketPlacement | null> {
  const key = slug?.trim();
  if (!key) return null;
  return (await getPlacementLookup()).get(key) ?? null;
}

/** Every `{ state, city }` slug pair in the index — one per city page. */
export async function getAllCityParams(): Promise<{ state: string; city: string }[]> {
  const index = await getGeoIndex();
  return index.states.flatMap((state) =>
    state.cities.map((city) => ({ state: state.slug, city: city.slug }))
  );
}
