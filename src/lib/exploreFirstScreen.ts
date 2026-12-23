/**
 * The explorer's first screen, ranked where the data already is.
 *
 * The explorer used to download every market (about 1.2 MB compressed, in ten
 * requests) before it could show the reader the markets near them. The server
 * holds the same records in memory, so it now picks that first page itself
 * and sends 36 cards; the browser fetches the whole dataset only when a
 * search, filter, sort, map or page change needs it.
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
   * The photos of the first `EAGER_PHOTO_CARDS` cards, as `next/image` will
   * ask for them, so the page can start on them before the explorer's code
   * has run. Added by the route; absent from the pure ranking.
   */
  eagerPhotos?: { srcSet: string; sizes: string }[];
}

export function firstScreen(records: FarmerMarket[], origin: BrowseOrigin | null | undefined): FirstScreen {
  const ranked = recommendedOrder(withDistanceFrom(records, origin));
  return {
    markets: ranked.slice(0, EXPLORER_PAGE_SIZE),
    total: ranked.length,
    nearCount: origin
      ? ranked.filter((market) => (market.distance ?? Infinity) <= NEAR_RADIUS_MILES).length
      : 0,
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
