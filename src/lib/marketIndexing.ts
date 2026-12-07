/**
 * Which market pages search engines are asked to index.
 *
 * After Google's November 2026 core update the whole site dropped to about
 * position 60. Its guidance for that case is to judge the site as a whole:
 * pages that tell a visitor nothing count against the pages that do. About one
 * listing in five is a name and an address from an old register, with no
 * market day, website, phone number or social page, and nobody has confirmed
 * it. A visitor cannot plan a trip from that, so those pages still render for
 * anyone who follows a link but carry `noindex, follow` and stay out of the
 * sitemap. The moment a listing gains one of those facts, or an organizer
 * claims it, it is indexable again with no other change.
 *
 * The page and the sitemap both call this, so they cannot disagree. Pure, and
 * unit tested in `marketIndexing.test.ts`.
 */

export interface MarketIndexingRecord {
  days?: readonly string[] | null;
  websites?: readonly string[] | null;
  phone_numbers?: readonly string[] | null;
  social_media?: readonly string[] | null;
  /** Dropped from the source register and possibly closed (`src/lib/freshness.ts`). */
  unverified?: boolean;
  verified?: boolean;
  /** Facts the market itself published (hours, schedules). */
  first_party?: unknown;
  /** Present once an organizer has claimed the listing. */
  organizer?: unknown;
}

const any = (value: readonly string[] | null | undefined) => Boolean(value && value.some((item) => item.trim()));

/** The listing states at least one thing a visitor can act on beyond the address. */
export function hasPlanningFacts(market: MarketIndexingRecord): boolean {
  return any(market.days) || any(market.websites) || any(market.phone_numbers) || any(market.social_media);
}

/** Someone who would know (the market, its organizer, a checked source) stands behind the listing. */
function isVouchedFor(market: MarketIndexingRecord): boolean {
  return market.verified === true || Boolean(market.first_party) || Boolean(market.organizer);
}

/** False for a listing that may be closed, or that is a bare unconfirmed name and address. */
export function isMarketIndexable(market: MarketIndexingRecord): boolean {
  if (isVouchedFor(market)) return true;
  if (market.unverified === true) return false;
  return hasPlanningFacts(market);
}
