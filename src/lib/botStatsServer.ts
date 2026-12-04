/**
 * Collects the numbers for `GET /api/bot/stats` and shapes them with
 * `buildBotStats`. Read only. The only row content that leaves this module
 * is the public listing (slug, name, city, state) of each claimed market.
 */
import 'server-only';
import { and, count, eq, isNotNull, isNull, min, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { dbSchema, getDb } from '@/db';
import governmentManifest from '../../data/sources/government_markets.manifest.json';
import { buildBotStats } from './botStats';
import { getMarketsByIds } from './organizer';

const { marketManagers, marketClaims, marketChangeRequests, vendors, vendorApplications } = dbSchema;

async function total(table: PgTable, where?: SQL): Promise<number> {
  const query = getDb().select({ n: count() }).from(table);
  const [row] = await (where ? query.where(where) : query);
  return Number(row?.n ?? 0);
}

export async function collectBotStats(now = new Date()) {
  const db = getDb();
  const [
    managerAccounts,
    claimAccounts,
    managedMarkets,
    claimsPending,
    claimsApproved,
    editsSubmitted,
    editsPending,
    editsApproved,
    vendorAccounts,
    vendorsWaitlisted,
    [activeListings],
  ] = await Promise.all([
    db.selectDistinct({ userId: marketManagers.userId }).from(marketManagers),
    db.selectDistinct({ userId: marketClaims.userId }).from(marketClaims),
    db
      .select({ marketId: marketManagers.marketId, claimedAt: min(marketManagers.createdAt) })
      .from(marketManagers)
      .groupBy(marketManagers.marketId),
    total(marketClaims, eq(marketClaims.status, 'pending')),
    total(marketClaims, eq(marketClaims.status, 'approved')),
    total(marketChangeRequests),
    total(marketChangeRequests, eq(marketChangeRequests.status, 'pending')),
    total(marketChangeRequests, eq(marketChangeRequests.status, 'approved')),
    total(vendors),
    // Signed up, but no profile has been approved yet, so nothing is public.
    total(vendors, isNull(vendors.profile)),
    // A vendor shown on a market page: approved there, with a live profile, not suspended.
    db
      .select({ n: count() })
      .from(vendorApplications)
      .innerJoin(vendors, eq(vendorApplications.vendorId, vendors.id))
      .where(and(eq(vendorApplications.status, 'approved'), isNotNull(vendors.profile), isNull(vendors.suspendedAt))),
  ]);

  // Names and places come from the published listings, the same lookup /admin uses.
  const claimedAt = new Map(managedMarkets.map((row) => [row.marketId, row.claimedAt]));
  const listings = await getMarketsByIds([...claimedAt.keys()]);

  return buildBotStats({
    asOf: now,
    operatorAccounts: new Set([...managerAccounts, ...claimAccounts].map((row) => row.userId)).size,
    claimsPending,
    claimsApproved,
    claimedMarkets: listings.map((market) => ({
      slug: market.slug,
      name: market.name,
      city: market.city,
      state: market.state,
      claimedAt: claimedAt.get(market.id),
    })),
    listingEdits: { submitted: editsSubmitted, pending: editsPending, approved: editsApproved },
    vendors: { accounts: vendorAccounts, waitlisted: vendorsWaitlisted, activeListings: Number(activeListings?.n ?? 0) },
    lastGovernmentRefreshAt: (governmentManifest as { generated_at?: string }).generated_at,
  });
}
