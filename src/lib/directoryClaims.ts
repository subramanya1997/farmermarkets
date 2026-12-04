/**
 * Claiming an imported listing (/vendors/<slug>/claim).
 *
 * The claimant gets an ordinary vendor account whose draft is prefilled from
 * the listing, and the listing remembers who claimed it. Nothing changes in
 * public yet: the draft goes through the usual admin review, which sees the
 * claimed listing next to it, and only once that profile is live does the
 * listing hand over to the owner's page (src/app/(site)/vendors/[slug]).
 */

import 'server-only';
import { and, eq, isNull, or } from 'drizzle-orm';
import { getDb } from '@/db';
import { directoryVendors, vendors } from '@/db/schema';
import type { SessionUser } from './organizer';
import { ensureVendor } from './vendors';
import { readVendorDraft } from './vendorProfile';
import type { DirectoryVendor } from './directoryVendors';

export type ClaimResult = { ok: true } | { ok: false; reason: 'claimed-by-someone-else' };

/** The profile draft a listing gives its claimant. Anything the schema rejects is dropped. */
export function draftFromListing(listing: DirectoryVendor) {
  return readVendorDraft({
    name: listing.name,
    description: listing.description?.slice(0, 1200) ?? '',
    website: listing.website ?? undefined,
    social_profiles: listing.socialProfiles.slice(0, 6),
    products: listing.productCodes,
    items: listing.products.map((p) => p.name.slice(0, 60)).slice(0, 20),
    photos: [],
  });
}

export async function claimListing(user: SessionUser, listing: DirectoryVendor): Promise<ClaimResult> {
  const vendor = await ensureVendor(user, 'self');
  const db = getDb();

  // First claimant wins; claiming again from the same account is a no-op.
  const [claimed] = await db
    .update(directoryVendors)
    .set({ claimedVendorId: vendor.id, updatedAt: new Date() })
    .where(
      and(
        eq(directoryVendors.id, listing.id),
        or(isNull(directoryVendors.claimedVendorId), eq(directoryVendors.claimedVendorId, vendor.id)),
      ),
    )
    .returning({ id: directoryVendors.id });
  if (!claimed) return { ok: false, reason: 'claimed-by-someone-else' };

  // Prefill only an empty account; never overwrite what the owner already wrote.
  if (!vendor.profile && !vendor.proposed) {
    const draft = draftFromListing(listing);
    await db
      .update(vendors)
      .set({ name: draft.name, proposed: draft, updatedAt: new Date() })
      .where(eq(vendors.id, vendor.id));
  }
  return { ok: true };
}

/** The listing an account vendor claimed, for the admin review screen. */
export async function claimedListingFor(vendorId: string): Promise<{ slug: string; name: string; place: string } | null> {
  try {
    const [row] = await getDb()
      .select({ slug: directoryVendors.slug, name: directoryVendors.name, city: directoryVendors.city, state: directoryVendors.state })
      .from(directoryVendors)
      .where(eq(directoryVendors.claimedVendorId, vendorId))
      .limit(1);
    return row ? { slug: row.slug, name: row.name, place: [row.city, row.state].filter(Boolean).join(', ') } : null;
  } catch {
    return null;
  }
}
