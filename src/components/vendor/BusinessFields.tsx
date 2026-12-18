'use client';

import { useState } from 'react';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { FieldGroup } from './fields';
import { BusinessName } from './BusinessName';
import { fillVendorDraft, type ListingMatch } from '@/lib/vendorAutofill';
import { vendorStartSchema, type VendorProfile } from '@/lib/vendorProfile';
import { websiteWithProtocol } from '@/lib/marketOnboarding';
import { AboutFields, LinkFields, type DetailForm, type DetailProps } from './ProfileDetails';
import { VendorLocation, type LocationDraft, type LocationHint } from './VendorLocation';
import { LINK } from './bits';

type Product = (typeof PRODUCT_CODES)[number];

export type SelectedListing = LocationHint & { slug: string; name: string };

/** The same details use top-level field paths in Profile and nested paths on signup. */
export function startFieldIssues(input: unknown) {
  const result = vendorStartSchema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => ({
    path: issue.path.join('.').replace(/^claim\./, ''),
    message: issue.message,
  }));
}

export function useBusinessFields(initial: VendorProfile) {
  const [details, setDetails] = useState<DetailForm>();
  const [location, setLocation] = useState<LocationDraft | undefined>(initial.location);
  const [name, setName] = useState(initial.name);
  const [products, setProducts] = useState(initial.products);
  const [selection, setSelection] = useState<{ match: ListingMatch; name: string; products: Product[] }>();
  function pick(match: ListingMatch) {
    setSelection({ match, name, products });
    const filled = fillVendorDraft(initial, match.profile);
    setDetails({
      description: filled.description ?? '', website: filled.website ?? '',
      items: filled.items, social_profiles: filled.social_profiles,
    });
    setName(match.profile.name);
    if (!products.length) setProducts(match.profile.products);
  }
  function undo() {
    if (!selection) return;
    if (name === selection.match.profile.name) setName(selection.name);
    if (products === selection.match.profile.products) setProducts(selection.products);
    setSelection(undefined);
    setDetails(undefined);
  }
  function update<K extends keyof DetailForm>(key: K, value: DetailForm[K]) {
    setDetails((current) => current && { ...current, [key]: value });
  }
  const match = selection?.match;
  return {
    location, onLocation: setLocation,
    name, products, onName: setName, onProducts: setProducts, onPick: pick, onUndo: undo,
    listing: match && { slug: match.slug, name: match.profile.name, place: match.place, center: match.center, zip: match.zip },
    details: details && { form: details, update },
    claim: match && details ? {
      slug: match.slug,
      description: details.description.trim(),
      website: websiteWithProtocol(details.website),
      items: details.items.map((item) => item.trim()).filter(Boolean),
      social_profiles: details.social_profiles.map((row) => ({ ...row, url: row.url.trim() })).filter((row) => row.url),
    } : undefined,
  };
}

export function BusinessFields({
  name,
  products,
  onName,
  onProducts,
  listing,
  onPick,
  onUndo,
  details,
  requested,
  location,
  onLocation,
}: {
  location?: LocationDraft;
  onLocation?: (location?: LocationDraft) => void;
  listing?: SelectedListing;
  onPick?: (match: ListingMatch) => void;
  onUndo?: () => void;
  details?: DetailProps;
  requested?: boolean;
  name: string;
  products: Product[];
  onName: (name: string) => void;
  onProducts: (products: Product[]) => void;
}) {
  const [editName, setEditName] = useState(name.trim().length < 2);
  const [editProducts, setEditProducts] = useState(!products.length);
  return (
    <>
      {editName ? (
        <BusinessName name={name} onName={onName} onPick={listing ? undefined : onPick} />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 font-semibold break-words">{name}</span>
          <button className={LINK + ' min-h-11'} type="button" onClick={() => setEditName(true)}>
            Edit name
          </button>
        </div>
      )}
      {listing && (
        <div className="rounded-lg bg-green-50 px-3 py-2 text-sm dark:bg-green-950/40">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 break-words">
              <a className={LINK} href={`/vendors/${listing.slug}`} target="_blank" rel="noopener">{listing.name}</a>
              {listing.place && ` · ${listing.place}`}
            </p>
            {onUndo && <button type="button" className={LINK + ' min-h-11 shrink-0'} onClick={() => { onUndo(); setEditName(true); setEditProducts(true); }}>Remove match</button>}
          </div>
          <p>{requested ? 'Listing requested with your profile.' : onUndo ? 'We’ll review your request to link this listing when you submit.' : 'Linked to your profile.'}</p>
          {details && (
            <details className="mt-1">
              <summary className="cursor-pointer py-2 font-medium">Review and edit details</summary>
              <div className="flex flex-col gap-4 py-2">
                <AboutFields {...details} />
                <LinkFields {...details} />
              </div>
            </details>
          )}
        </div>
      )}
      {editProducts ? (
        <FieldGroup legend="What you sell" path="products">
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
            {PRODUCT_CODES.map((code) => (
              <label key={code} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="products"
                  value={code}
                  className="size-4 shrink-0 accent-green-700"
                  checked={products.includes(code)}
                  onChange={(event) => onProducts(event.target.checked ? [...products, code] : products.filter((item) => item !== code))}
                />
                {PRODUCT_LABELS[code]}
              </label>
            ))}
          </div>
        </FieldGroup>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">{products.map((code) => PRODUCT_LABELS[code]).join(', ')}</span>
          <button className={LINK + ' min-h-11 shrink-0'} type="button" onClick={() => setEditProducts(true)}>
            Edit products
          </button>
        </div>
      )}
      {onLocation && <VendorLocation value={location} hint={listing} onChange={onLocation} />}
    </>
  );
}
