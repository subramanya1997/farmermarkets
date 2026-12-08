import 'server-only';
import { cache } from 'react';
import { organizerOverview, type OrganizerMarketSummary, type SessionUser } from '@/lib/organizer';
import { checklistsFor, pendingApplicationCounts } from '@/lib/vendors';

/** A market on the organizer's home, with what its vendor desk is waiting on. */
export interface OrganizerHomeMarket extends OrganizerMarketSummary {
  /** Vendor applications waiting for this organizer's decision. */
  vendorsWaiting: number;
  /** The organizer has listed at least one document vendors should send. */
  hasChecklist: boolean;
}

/**
 * One overview read per request, shared by the dashboard layout (market
 * links, their dots and counts), the overview page and the market pages.
 * Keyed on the session user object, which `getSessionUser` already caches per
 * request. A claimant has no vendor desk until the claim is approved.
 */
export const cachedOrganizerOverview = cache(async (user: SessionUser): Promise<OrganizerHomeMarket[]> => {
  const summaries = await organizerOverview(user);
  const desks = summaries.filter((summary) => !summary.awaitingClaim && summary.role !== 'helper').map((summary) => summary.market.id);
  const [waiting, checklists] = await Promise.all([pendingApplicationCounts(desks), checklistsFor(desks)]);
  return summaries.map((summary) => ({
    ...summary,
    vendorsWaiting: waiting.get(summary.market.id) ?? 0,
    hasChecklist: (checklists.get(summary.market.id)?.items.length ?? 0) > 0,
  }));
});
