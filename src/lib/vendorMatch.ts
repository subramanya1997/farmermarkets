import type { FarmerMarket } from './api';
import type { DiscoveryHit } from './vendorDiscovery';
import { categoryStandings, type SeasonCategories, type ProductCode } from './seasonRules.ts';
import { PRODUCT_LABELS } from '../components/organizer/editor/labels.ts';

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The organizer's allowed categories and caps outrank public directory clues.
 * Only describe evidence, never promise a spot or imply market approval.
 */
export function matchForVendor(
  market: FarmerMarket,
  season: SeasonCategories,
  approved: Record<string, number>,
  products: readonly ProductCode[],
  items: readonly string[],
): Pick<DiscoveryHit, 'match' | 'categoryNote'> {
  if (!products.length) return {};
  const relevant = categoryStandings(season, approved).filter(s => products.includes(s.code));
  if (!relevant.length) return { categoryNote: 'Your categories aren’t listed for this season' };
  const available = relevant.filter(s => !s.full);
  if (!available.length) return { categoryNote: 'Your categories are full. A waitlist may be available.' };
  const named = new Set(items.map(normalize).filter(Boolean));
  const item = market.products?.find(p => named.has(normalize(p)));
  if (item && available.length === products.length) return { match: 'Market lists ' + normalize(item) };
  const listed = available.find(({ code }) => {
    const verified = market.first_party?.products?.categories;
    if (verified?.length) return verified.some(c => c.value.code === code);
    return market[code === 'preserves' ? 'has_jams' : `has_${code}` as const] === true;
  });
  const code = (listed ?? available[0]).code;
  const label = PRODUCT_LABELS[code].toLowerCase();
  if (season.limited) return { match: 'Accepts ' + label };
  if (listed) return { match: 'Market lists ' + label };
  return {};
}
