/**
 * The explorer's first screen, ranked where the data already is.
 *
 * The explorer used to download every market (about 1.2 MB compressed, in ten
 * requests) before it could show the reader the markets near them. The server
 * holds the same records in memory, so it now picks that first page itself:
 * rendered into the page where the reader's place is known when the page is
 * requested (`src/lib/explorerInitial.ts`), and from `/api/explore` when the
 * browser finds it out later. The browser fetches the whole dataset only
 * when a search, filter, sort, map or page change needs it.
 *
 * Pure and shared: `Markets.tsx` uses the same ordering functions on the full
 * dataset, so nothing moves on screen when that arrives.
 */

import type { FarmerMarket } from '@/lib/api';
import { recommendedOrder, withDistanceFrom, type BrowseOrigin } from './marketSearch.ts';

/**
 * Cards per page in the explorer grid. Must stay a multiple of 12: the grid
 * renders 2, 3, or 4 columns depending on viewport, and 12 is the smallest
 * count they all divide, so a full page never ends on a ragged row.
 */
export const EXPLORER_PAGE_SIZE = 36;

/** The cards at the top of the grid on any screen; their photos are fetched first. */
export const EAGER_PHOTO_CARDS = 2;

/** "Near Austin, Texas · 236 markets within 50 mi": the radius the header counts. */
export const NEAR_RADIUS_MILES = 50;

export interface FirstScreen {
  /** Page one of the recommended order, each with its distance when the origin is known. */
  markets: FarmerMarket[];
  /** Every listed market, for "9,122 markets" and the page count. */
  total: number;
  /** Markets within `NEAR_RADIUS_MILES` of the origin; 0 without one. */
  nearCount: number;
  /**
   * Every country with a listed market, for the country filter: the reader's
   * own first, then by how near the closest market is. The same on every
   * answer for one origin. Missing from answers cached before it was added.
   */
  countries?: string[];
}

/** Where a first screen was ranked from, as the explorer prints it ("Near Austin, Texas"). */
export interface ExplorerPlace {
  lat: number;
  lon: number;
  city?: string;
  state?: string;
  country?: string;
}

/**
 * A first screen the page itself arrived with: the server rendered the
 * explorer for this place (null: for no place in particular), so the cards
 * are in the HTML and the browser asks for nothing.
 */
export interface ExplorerInitial {
  location: ExplorerPlace | null;
  screen: FirstScreen;
}

/** `/api/explore` for a location; the bare path without one. */
export function firstScreenUrl(location: { lat: number; lon: number } | null): string {
  return location ? `/api/explore?lat=${location.lat}&lon=${location.lon}` : '/api/explore';
}

/**
 * The countries in a list, nearest first: each ranked by its closest market
 * to the reader, so the filter leads with where they are. With no location
 * every distance is the same and the order is alphabetical.
 */
export function countriesNearestFirst(markets: (Pick<FarmerMarket, 'country'> & { distance?: number })[]): string[] {
  const nearest = new Map<string, number>();
  for (const market of markets) {
    if (!market.country) continue;
    const distance = market.distance ?? Infinity;
    const known = nearest.get(market.country);
    if (known === undefined || distance < known) nearest.set(market.country, distance);
  }
  return [...nearest.entries()]
    .sort(([leftName, left], [rightName, right]) => (left !== right ? left - right : leftName.localeCompare(rightName, 'en')))
    .map(([name]) => name);
}

export function firstScreen(records: FarmerMarket[], origin: BrowseOrigin | null | undefined): FirstScreen {
  const located = withDistanceFrom(records, origin);
  const ranked = recommendedOrder(located);
  return {
    markets: ranked.slice(0, EXPLORER_PAGE_SIZE),
    total: ranked.length,
    nearCount: origin
      ? ranked.filter((market) => (market.distance ?? Infinity) <= NEAR_RADIUS_MILES).length
      : 0,
    countries: countriesNearestFirst(located),
  };
}

/**
 * Coordinates as the explorer sends and ranks them: two decimals, about a
 * kilometre. An IP lookup is no finer than that, and one spelling per place
 * lets the CDN answer every reader in a town from one cached response.
 */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}
