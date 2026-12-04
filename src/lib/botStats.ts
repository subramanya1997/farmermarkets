/**
 * The response of `GET /api/bot/stats` (docs/organizer-bot.md): live counts
 * for operators, listing edits and vendors, plus the public listing of each
 * claimed market. No emails, account names, tokens or message text. This
 * module is pure (botStatsServer.ts collects the numbers) so the shape is
 * unit-tested and stays stable.
 */

type Timestamp = Date | string | null | undefined;

/** An ISO-8601 UTC timestamp, or null for a missing or unparseable value. */
export function isoOrNull(value: Timestamp): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export interface StatsInput {
  asOf: Date;
  /** Distinct accounts that manage a market or have asked to. */
  operatorAccounts: number;
  claimsPending: number;
  claimsApproved: number;
  /** One per market with at least one manager; `claimedAt` is when the first was added. */
  claimedMarkets: { slug: string; name: string; city?: string | null; state?: string | null; claimedAt: Timestamp }[];
  listingEdits: { submitted: number; pending: number; approved: number };
  vendors: { accounts: number; waitlisted: number; activeListings: number };
  /** `generated_at` of the official data manifest. */
  lastGovernmentRefreshAt: Timestamp;
}

export function buildBotStats(input: StatsInput) {
  const claimedMarkets = input.claimedMarkets
    .map((market) => ({
      slug: market.slug,
      name: market.name,
      city: market.city ?? '',
      state: market.state ?? '',
      claimedAt: isoOrNull(market.claimedAt),
    }))
    // Newest claim first; ISO strings sort by time.
    .sort((a, b) => (b.claimedAt ?? '').localeCompare(a.claimedAt ?? '') || a.slug.localeCompare(b.slug));

  return {
    asOf: input.asOf.toISOString(),
    operators: {
      accountsTotal: input.operatorAccounts,
      marketsClaimedTotal: claimedMarkets.length,
      claimsPending: input.claimsPending,
      claimsApproved: input.claimsApproved,
      claimedMarkets,
    },
    listingEdits: {
      submittedTotal: input.listingEdits.submitted,
      pendingReview: input.listingEdits.pending,
      approvedTotal: input.listingEdits.approved,
    },
    vendors: {
      accountsTotal: input.vendors.accounts,
      waitlistedTotal: input.vendors.waitlisted,
      activeListingsTotal: input.vendors.activeListings,
    },
    dataFreshness: {
      lastGovernmentRefreshAt: isoOrNull(input.lastGovernmentRefreshAt),
    },
  };
}

export type BotStats = ReturnType<typeof buildBotStats>;
