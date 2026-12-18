import type { DirectoryVendor } from './directoryVendors';
import { placeLabel } from './directoryVendorRules.ts';
import { readVendorDraft, vendorProfileSchema, type VendorProfile } from './vendorProfile.ts';

type ListingData = Pick<DirectoryVendor, 'slug' | 'name' | 'city' | 'state' | 'website' | 'description' | 'productCodes' | 'products' | 'socialProfiles'>;

export interface ListingMatch {
  slug: string;
  place: string;
  profile: VendorProfile;
}

/** Allow only public, editable fields. A directory photo is not an account upload. */
export function listingMatch(listing: ListingData): ListingMatch {
  const social = listing.socialProfiles.flatMap((value) => {
    const parsed = vendorProfileSchema.shape.social_profiles.element.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
  const categories = listing.productCodes.filter((code) => vendorProfileSchema.shape.products.element.safeParse(code).success);
  const items = listing.products.map((p) => typeof p?.name === 'string' ? p.name.trim().slice(0, 60) : '').filter(Boolean);
  return {
    slug: listing.slug,
    place: placeLabel(listing.city, listing.state),
    profile: readVendorDraft({
      name: listing.name.trim().slice(0, 120),
      description: listing.description?.trim().slice(0, 1200),
      website: listing.website ?? undefined,
      social_profiles: social.slice(0, 6),
      products: [...new Set(categories)],
      items: [...new Set(items)].slice(0, 20),
      photos: [],
    }),
  };
}

/** A vendor's draft, including fields supplied on an invitation, takes priority. */
export function fillVendorDraft(draft: VendorProfile, from: VendorProfile): VendorProfile {
  return {
    ...draft,
    name: draft.name || from.name,
    products: draft.products.length ? draft.products : from.products,
    items: draft.items.some((item) => item.trim()) ? draft.items : from.items,
    description: draft.description?.trim() ? draft.description : from.description,
    website: draft.website?.trim() ? draft.website : from.website,
    social_profiles: draft.social_profiles.some((row) => row.url.trim()) ? draft.social_profiles : from.social_profiles,
  };
}
