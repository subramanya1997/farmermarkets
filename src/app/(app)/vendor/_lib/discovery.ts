import 'server-only';
import { approximate, visiblePin, type DiscoveryOrigin } from '@/lib/vendorDiscovery';
import { marketsByStoredId, type VendorOverview } from '@/lib/vendors';

/** Explain the reference point. A market address is never presented as the vendor's current position. */
export async function discoveryOrigin(overview: VendorOverview): Promise<DiscoveryOrigin | undefined> {
  const pin = overview.draft.location?.coordinates ?? overview.live?.location?.coordinates;
  if (pin) return { ...approximate(pin), label: 'your business location' };
  const markets = [
    ...overview.applications.flatMap(a => a.market && !a.past && ['approved', 'pending', 'waitlisted'].includes(a.status) ? [a.market] : []),
    ...overview.suggestedMarkets,
  ];
  if (!markets.length) return;
  const byId = await marketsByStoredId(markets.map(m => m.id));
  for (const ref of markets) {
    const market = byId.get(ref.id);
    const point = market && visiblePin(market);
    if (point) {
      return { ...approximate(point), label: ref.name };
    }
  }
}

export function discoveryApplications(overview: VendorOverview) {
  return overview.applications.flatMap(a => a.market && !a.past && ['approved', 'pending', 'waitlisted'].includes(a.status)
    ? [{ slug: a.market.slug, seasonId: a.season?.id ?? null, status: a.status }] : []);
}
