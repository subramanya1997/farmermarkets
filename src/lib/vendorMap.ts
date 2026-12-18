import 'server-only';
import { and, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { vendors } from '@/db/schema';
import { haversineKm } from './geo';
import type { VendorPoint, VendorSearchHit, VendorSearchOptions } from './directoryVendors';
import { readVendorProfile } from './vendorProfile';

/** The directory omits claimed listings. Add back only owner-confirmed public
 * locations, from the approved profile, never the proposal or its ZIP center. */
export async function vendorMapProfiles(options: VendorSearchOptions) {
  if (options.organic) return []; // Owner profiles do not have an organic certification field.
  const rows = await getDb().select({ slug: vendors.slug, profile: vendors.profile }).from(vendors)
    .where(and(isNull(vendors.suspendedAt), sql`${vendors.profile}->'location' is not null`));
  const terms = (options.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const box = options.bbox;
  return rows.flatMap(({ slug, profile }) => {
    const owner = readVendorProfile(profile);
    if (!owner?.location) return [];
    const { address, locality, coordinates: { lat, lon } } = owner.location;
    if (box && (lon < box[0] || lat < box[1] || lon > box[2] || lat > box[3])) return [];
    if (options.codes?.some((code) => !owner.products.includes(code))) return [];
    const text = [owner.name, address, locality, ...owner.items].join(' ').toLowerCase();
    if (!terms.every((word) => text.includes(word))) return [];
    const photo = owner.photos[0];
    const card: VendorSearchHit = {
      slug, name: owner.name, place: locality, vendorType: null, productCodes: owner.products,
      productNames: owner.items.slice(0, 4), productCount: owner.items.length,
      cover: photo ? { ...photo, alt: photo.alt ?? '' } : null, photoCount: owner.photos.length,
      organic: false, isFarm: false, inSeason: [],
      distanceKm: options.lat !== undefined && options.lon !== undefined ? haversineKm(options.lat, options.lon, lat, lon) : null,
    };
    const point: VendorPoint = [slug, owner.name, lat, lon];
    return [{ point, card }];
  });
}
