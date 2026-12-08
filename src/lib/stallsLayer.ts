/**
 * Which markets have a stall map, read for public market pages.
 *
 * Same loading strategy as the vendor layer (./vendorLayer): one read for the
 * whole `next build`, one read per render at runtime with React `cache()`.
 * The market page stays static and only learns "this market has a stall
 * map"; the map itself (who is where on the next market day) is fetched by
 * the browser from `/api/markets/<slug>/stalls`, so a new assignment or a
 * vendor calling off shows without rebuilding the page.
 *
 * Nothing here needs a session, so public pages can import it freely.
 */
import 'server-only';
import { cache } from 'react';
import { DatabaseUnavailableError } from '@/db';
import { marketIdsWithStalls } from './stalls';

async function queryMarkets(): Promise<Set<string>> {
  try {
    return await marketIdsWithStalls();
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) return new Set();
    throw error;
  }
}

let buildMarkets: Promise<Set<string>> | null = null;

const runtimeMarkets = cache(queryMarkets);

/** True when the market's organizer has drawn at least one stall. False when the database is unavailable. */
export async function marketHasStallMap(marketId: string): Promise<boolean> {
  try {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      buildMarkets ??= queryMarkets().catch((error) => {
        console.error('Could not load stall maps during build:', error);
        return new Set<string>();
      });
      return (await buildMarkets).has(marketId);
    }
    return (await runtimeMarkets()).has(marketId);
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') console.error('Stall maps unavailable:', error);
    return false;
  }
}
