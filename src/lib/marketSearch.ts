/**
 * Search relevance and listing rank for the market explorer.
 *
 * Pure functions of market records (unit tested in
 * `src/lib/marketSearch.test.ts`), so the ranking rules live in one place:
 *
 *  - Text relevance: every query token must match some field, and matches are
 *    weighted by field (name over city over address) and by quality (exact
 *    over prefix over substring).
 *  - Verification: records recently supported by verified research or a
 *    current official source rank above unconfirmed ones; records the
 *    upstream directory dropped rank below them.
 *  - Distance: nearness multiplies the text match, strongly inside the
 *    reader's area and fading with distance, so a generic query stays local
 *    while a search for another place is still decided by the text.
 *  - Richness: listings that tell a visitor more (hours, website, phone,
 *    social pages) and that people have recently opened get a bounded boost
 *    too; see `marketRichness.ts`.
 */

import type { FarmerMarket } from '@/lib/api';
import { effectiveDistance } from './marketRichness.ts';
import { calculateDistance } from './utils.ts';

/** Query text → lowercase tokens; punctuation splits, empty tokens drop. */
export function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}&']+/u)
    .filter(Boolean);
}

interface WeightedField {
  value: string | undefined;
  weight: number;
}

function fieldsFor(market: FarmerMarket): WeightedField[] {
  return [
    { value: market.name, weight: 10 },
    { value: market.city, weight: 8 },
    { value: market.zip_code, weight: 8 },
    { value: market.state, weight: 6 },
    { value: market.country, weight: 5 },
    { value: market.country_code, weight: 5 },
    { value: market.address, weight: 3 },
  ];
}

/**
 * How well one token matches one field: 3 for the whole field, 2 for a field
 * prefix, 1.5 for a word prefix inside the field, 1 for a bare substring,
 * 0 for no match.
 */
function matchQuality(field: string, token: string): number {
  if (field === token) return 3;
  if (field.startsWith(token)) return 2;
  const at = field.indexOf(token);
  if (at === -1) return 0;
  return /[^\p{L}\p{N}]/u.test(field.charAt(at - 1)) ? 1.5 : 1;
}

/**
 * Text relevance of one market for the tokenized query, or 0 when any token
 * fails to match (AND semantics — "palo alto honey" should not return every
 * market in Palo Alto).
 */
export function textRelevance(market: FarmerMarket, tokens: string[]): number {
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const { value, weight } of fieldsFor(market)) {
      if (!value) continue;
      const quality = matchQuality(value.toLowerCase(), token);
      if (quality * weight > best) best = quality * weight;
    }
    if (best === 0) return 0;
    total += best;
  }

  // Whole-phrase bonus on the name, so "downtown palo alto" ranks the market
  // actually named that over three incidental token hits.
  const name = market.name.toLowerCase();
  const phrase = tokens.join(' ');
  if (phrase.length > 0) {
    if (name === phrase) total += 40;
    else if (name.startsWith(phrase)) total += 25;
    else if (name.includes(phrase)) total += 15;
  }

  return total;
}

/**
 * Rank adjustment for the record's verification standing. Sized against the
 * text weights above: enough to reorder comparable matches, not enough to
 * push a poor match past a good one.
 */
export function verificationBoost(market: Pick<FarmerMarket, 'verified' | 'unverified'>): number {
  if (market.unverified) return -30;
  if (market.verified) return 12;
  return 0;
}

/**
 * How much nearness multiplies a text match: up to 3 (quadrupling the match)
 * at the reader's doorstep, still about 2 at 25 miles, half strength at 40,
 * about 0.4 at 100 miles and nothing across the country. It holds up across
 * a metro area and then falls away quickly. Missing distances contribute
 * nothing.
 *
 * A multiplier, not added points, for two reasons. A generic query
 * ("downtown", "saturday") stays local: a market in the reader's area beats
 * a slightly tidier name match several states away, and the richness boost
 * cannot pull a far market over a near one. And a weak match cannot ride on
 * nearness alone: searching "portland" from elsewhere still ranks markets in
 * Portland above a nearby one that merely sits on Portland Avenue.
 */
export function proximityBoost(distance: number | undefined): number {
  if (distance === undefined || !Number.isFinite(distance)) return 0;
  return 3 / (1 + (distance / 40) ** 2);
}

/**
 * Bounded boost for how much the listing can tell a visitor: up to 20 points
 * for a full record. Sized between the verification and proximity boosts, so
 * among comparable text matches in one area the well documented market
 * leads, and a much better text match still wins.
 */
export function richnessBoost(richness: number | undefined): number {
  return (Math.min(100, Math.max(0, richness ?? 0)) / 100) * 20;
}

/**
 * Markets matching `query`, best first. Non-matching records drop out.
 * Assumes the caller's input order is a sensible tie-break (the explorer
 * passes its distance-sorted list); the sort is stable so equal scores keep
 * that order.
 */
export function searchMarkets(markets: FarmerMarket[], query: string): FarmerMarket[] {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return markets;

  const scored: Array<{ market: FarmerMarket; score: number }> = [];
  for (const market of markets) {
    const relevance = textRelevance(market, tokens);
    if (relevance <= 0) continue;
    scored.push({
      market,
      score:
        relevance * (1 + proximityBoost(market.distance)) +
        verificationBoost(market) +
        richnessBoost(market.richness),
    });
  }

  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.market);
}

/**
 * Sort key for the recommended browse listing (no query): distance in miles
 * with the listing's richness folded in, lowest first. A full listing counts
 * at its real distance and an empty one as if it were 15 miles farther
 * (`effectiveDistance`), so within the reader's area the markets with hours,
 * a website and social pages lead, and a far market never jumps a near one
 * by more than that. Verification only breaks ties. Records the upstream
 * directory dropped go last. Without a location every distance is missing,
 * so the listing runs richest first.
 */
export function listingSortKey(
  market: Pick<FarmerMarket, 'distance' | 'verified' | 'unverified' | 'richness'>
): number {
  const distance =
    market.distance !== undefined && Number.isFinite(market.distance) ? market.distance : 25000;
  return (
    effectiveDistance(distance, market.richness) +
    (market.verified ? 0 : 0.01) +
    (market.unverified ? 100000 : 0)
  );
}

/** Sort key for the explicit "Nearest" order: plain distance, dropped records last. */
export function distanceSortKey(market: Pick<FarmerMarket, 'distance' | 'unverified'>): number {
  const distance =
    market.distance !== undefined && Number.isFinite(market.distance) ? market.distance : 25000;
  return distance + (market.unverified ? 100000 : 0);
}

/** A point to measure from: the reader's approximate location. */
export interface BrowseOrigin {
  lat: number;
  lon: number;
}

/**
 * Each market with its distance from `origin` in miles, nearest first. A
 * record with no coordinates gets `Infinity`. Without an origin the list is
 * returned as it came, with no distances.
 *
 * The server's first screen (`firstScreen` in `exploreFirstScreen.ts`) and the
 * explorer in the browser both rank through this and `recommendedOrder`, so
 * the cards the server sends are the ones the browser would have picked.
 */
export function withDistanceFrom<M extends Pick<FarmerMarket, 'location'>>(
  markets: M[],
  origin: BrowseOrigin | null | undefined
): (M & { distance?: number })[] {
  if (!origin) return markets;
  return markets
    .map((market) => ({
      ...market,
      distance:
        market.location?.lat && market.location?.lon
          ? calculateDistance(origin.lat, origin.lon, market.location.lat, market.location.lon)
          : Infinity,
    }))
    .sort((left, right) => {
      const difference = (left.distance || Infinity) - (right.distance || Infinity);
      return Number.isNaN(difference) ? 0 : difference;
    });
}

/**
 * The recommended browse order (no query): `listingSortKey`, lowest first.
 * Stable, so records with equal keys keep the order they came in.
 */
export function recommendedOrder<M extends Pick<FarmerMarket, 'distance' | 'verified' | 'unverified' | 'richness'>>(
  markets: M[]
): M[] {
  return [...markets].sort((left, right) => listingSortKey(left) - listingSortKey(right));
}
