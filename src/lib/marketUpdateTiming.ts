/**
 * Shopper updates: the limits, and which updates show right now. No
 * imports, so the public market page can use these without also loading the
 * validation library that `marketUpdateRules.ts` needs for posting.
 */

/** About two tweets' worth: room for a closure and a reason, not an article. */
export const MAX_UPDATE_LENGTH = 280;
/** Live and scheduled updates a market can have at once. */
export const MAX_OPEN_UPDATES = 3;
/** The longest an update can stay up. Longer news belongs in the listing. */
export const MAX_UPDATE_DAYS = 62;
/** How far ahead an update can be scheduled. */
export const MAX_SCHEDULE_AHEAD_DAYS = 366;

export type MarketUpdateState = 'scheduled' | 'live' | 'ended' | 'withdrawn';

export interface MarketUpdateTiming {
  startsAt: Date;
  endsAt: Date;
  withdrawnAt: Date | null;
}

/**
 * Posting, editing and withdrawing updates is for people who run the market:
 * a confirmed manager or an admin, signed in with a verified email. Someone
 * whose claim is still being checked can edit the listing, but cannot speak
 * to shoppers yet.
 */
export function canPostMarketUpdates(access: { emailVerified: boolean; isAdmin: boolean; managesMarket: boolean }): boolean {
  return access.emailVerified && (access.isAdmin || access.managesMarket);
}

export function marketUpdateState(update: MarketUpdateTiming, now: Date): MarketUpdateState {
  if (update.withdrawnAt) return 'withdrawn';
  if (update.endsAt.getTime() <= now.getTime()) return 'ended';
  if (update.startsAt.getTime() > now.getTime()) return 'scheduled';
  return 'live';
}

/** Still to come or showing now: what counts against MAX_OPEN_UPDATES. */
export function isOpenUpdate(update: MarketUpdateTiming, now: Date): boolean {
  const state = marketUpdateState(update, now);
  return state === 'live' || state === 'scheduled';
}

/** What shoppers see right now: live updates, the newest first, at most MAX_OPEN_UPDATES. */
export function currentMarketUpdates<T extends MarketUpdateTiming>(updates: readonly T[], now: Date): T[] {
  return updates
    .filter((update) => marketUpdateState(update, now) === 'live')
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    .slice(0, MAX_OPEN_UPDATES);
}
