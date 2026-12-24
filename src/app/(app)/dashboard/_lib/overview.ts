import 'server-only';
import { cache } from 'react';
import { organizerOverview, type OrganizerMarketSummary, type SessionUser } from '@/lib/organizer';
import { pendingApplicationsByMarket, type WaitingApplication } from '@/lib/vendors';

/** A market on the organizer's home, with what its vendor desk is waiting on. */
export interface OrganizerHomeMarket extends OrganizerMarketSummary {
  /** Vendor applications waiting for this organizer's decision. */
  vendorsWaiting: number;
  reviewQueue: WaitingApplication[];
}

/**
 * One overview read per request, shared by the dashboard layout (market
 * links, their dots and counts), the overview page and the market pages.
 * Keyed on the session user object, which `getSessionUser` already caches per
 * request. A claimant has no vendor desk until the claim is approved.
 */
export const cachedOrganizerOverview = cache(async (user: SessionUser): Promise<OrganizerHomeMarket[]> => {
  const summaries = await organizerOverview(user);
  const desks = summaries.filter((summary) => !summary.awaitingClaim && (summary.role === 'owner' || summary.role === 'manager')).map((summary) => summary.market.id);
  const waiting = await pendingApplicationsByMarket(desks);
  return summaries.map((summary) => ({
    ...summary,
    vendorsWaiting: waiting.get(summary.market.id)?.n ?? 0,
    reviewQueue: waiting.get(summary.market.id)?.applications ?? [],
  }));
});
