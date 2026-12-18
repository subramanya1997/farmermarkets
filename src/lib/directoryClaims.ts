import 'server-only';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { directoryVendors as listings } from '@/db/schema';
import { listingArea, listingMatch, type ListingMatch } from './vendorAutofill';
import type { DirectoryVendor } from './directoryVendors';

const area = { city: listings.city, state: listings.state, zip: listings.zip, lat: listings.lat, lon: listings.lon };

/** Use the indexed search text to narrow the candidates, then match business names only. */
export async function suggestListings(input: string): Promise<ListingMatch[]> {
  const name = input.trim().toLowerCase().slice(0, 120);
  if (name.length < 2) return [];
  const escaped = name.replace(/[\\%_]/g, (char) => `\\${char}`);
  const pattern = `%${escaped}%`;
  const rows = await getDb()
    .select({
      slug: listings.slug, name: listings.name, ...area,
      website: listings.website, description: listings.description,
      socialProfiles: listings.socialProfiles, productCodes: listings.productCodes, products: listings.products,
    })
    .from(listings)
    .where(and(isNull(listings.hiddenAt), isNull(listings.claimedVendorId),
      sql`${listings.searchText} like ${pattern}`, sql`lower(${listings.name}) like ${pattern}`))
    .orderBy(sql`lower(${listings.name}) = ${name} desc`, sql`lower(${listings.name}) like ${escaped + '%'} desc`,
      asc(listings.name), asc(listings.slug))
    .limit(5);
  return rows.map((row) => listingMatch(row as Pick<DirectoryVendor, keyof typeof row>));
}

/** Show the requested listing to its reviewer, or the existing link for a returning vendor. */
export async function claimedListingFor(vendorId: string, requestedId?: string | null) {
  const [row] = await getDb()
    .select({ slug: listings.slug, name: listings.name, ...area })
    .from(listings)
    .where(requestedId ? eq(listings.id, requestedId) : eq(listings.claimedVendorId, vendorId))
    .limit(1);
  return row ? { slug: row.slug, name: row.name, ...listingArea(row) } : null;
}
