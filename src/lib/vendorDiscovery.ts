import type { FarmerMarket } from './api';
import type { SeasonView } from './seasonsData';
import { haversineKm } from './geo.ts';
import { searchMarkets, tokenizeQuery } from './marketSearch.ts';

export type Center = { lat: number; lon: number };
export type DiscoveryOrigin = Center & { label: string };
export const RADII = [10, 25, 60] as const;
export type DiscoveryHit = {
  slug: string;
  name: string;
  city?: string;
  state?: string;
  miles: number | null;
  pin?: Center;
  match?: string;
  categoryNote?: string;
  weekdays: string;
  status: 'open' | 'directory' | 'closed' | 'soon' | 'paused' | 'full';
  seasonId: string | null;
  seasonName?: string;
  fees?: string;
  deadline?: string | null;
  opensOn?: string | null;
};

export function approximate(point: Center): Center {
  return { lat: +point.lat.toFixed(2), lon: +point.lon.toFixed(2) };
}

/** Do not send hidden, invalid or placeholder coordinates to the browser. */
export function visiblePin(market: Pick<FarmerMarket, 'location' | 'suppress_map'>): Center | undefined {
  const pin = market.location;
  if (market.suppress_map || !pin || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lon)
    || Math.abs(pin.lat) > 90 || Math.abs(pin.lon) > 180 || (!pin.lat && !pin.lon)) return;
  return { lat: pin.lat, lon: pin.lon };
}

/** Text search is nationwide. A location-only request is strictly nearest first. */
export function discoveryCandidates(all: FarmerMarket[], query: string, center: Center | null) {
  if (query ? !tokenizeQuery(query).length : !center) return [];
  const markets = query ? searchMarkets(all, query) : all;
  const found: { market: FarmerMarket; miles: number | null }[] = [];
  for (const market of markets) {
    const status = market.first_party?.operations?.status?.value.value;
    if (!market.slug || status === 'permanently_closed' || status === 'temporarily_closed') continue;
    const pin = visiblePin(market);
    const miles = center && pin
      ? haversineKm(center.lat, center.lon, pin.lat, pin.lon) / 1.609344 : null;
    if (!query && (miles === null || miles > RADII[2])) continue;
    found.push({ market, miles });
  }
  if (!query) found.sort((a,b) => a.miles! - b.miles! || a.market.name.localeCompare(b.market.name));
  return found;
}

export function intakeStatus(managed: boolean, accepting: boolean, season: SeasonView | null, today: string): DiscoveryHit['status'] {
  if (!accepting || season?.paused) return 'paused';
  if (!managed) return 'directory';
  if (!season || season.privateDraft || season.window === 'closed') return 'closed';
  if (season.window === 'not_yet') return 'soon';
  const offer = season.offer;
  if (offer) {
    const future = offer.dates.filter(day => day >= today);
    if (!future.length) return 'closed';
    if (!offer.types.some(type => future.some(day => !type.soldOut.includes(day)))) return 'full';
  }
  return 'open';
}

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const amount = (cents: number) => currency.format(cents / 100).replace(/\.00$/,'');

/** Show comparable posted rates, never a guessed total or a combination of different vendor types. */
export function publishedFees(offer: SeasonView['offer']): string | undefined {
  if (!offer?.types.length) return;
  const { dailyCents, reviewCents } = offer.types[0];
  if (offer.types.some(t => t.dailyCents !== dailyCents || t.reviewCents !== reviewCents)) return 'Fees vary by vendor type';
  const amounts = [
    dailyCents && amount(dailyCents) + ' per stall per day',
    reviewCents && amount(reviewCents) + ' review',
    offer.membershipCents && amount(offer.membershipCents) + ' membership',
    offer.plans.some(plan => plan.discountCents > 0) && dailyCents && 'Discounts available',
  ].filter(Boolean);
  return amounts.join(' · ') || 'No application or stall fees';
}
