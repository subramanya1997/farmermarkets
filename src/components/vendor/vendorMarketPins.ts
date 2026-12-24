import type { Center, DiscoveryHit } from '@/lib/vendorDiscovery';

type MapHit = DiscoveryHit & { pin?: Center; suppress_map?: boolean };

function valid(place?: Center): place is Center {
  return !!place && Number.isFinite(place.lat) && Number.isFinite(place.lon) &&
    Math.abs(place.lat) <= 85.051129 && Math.abs(place.lon) <= 180;
}

/** Only explicit public pins qualify. Never infer positions for hidden markets from a city or distance. */
export function vendorMarketPins(hits: MapHit[]) {
  return hits.flatMap(hit => valid(hit.pin) && !hit.suppress_map
    ? [{ slug: hit.slug, name: hit.name, lat: hit.pin.lat, lon: hit.pin.lon, open: hit.status === 'open' }]
    : []);
}

/** Include the approximate search origin in framing only. Never send it to the market layer. */
export function marketFrame(points: Center[], center?: Center): [number, number, number, number] | null {
  if (!points.length) return null;
  const extent = valid(center)
    ? [...points, { lat: +center.lat.toFixed(2), lon: +center.lon.toFixed(2) }]
    : points;
  const lat = extent.map(point => point.lat);
  const lon = extent.map(point => point.lon);
  return [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
}
