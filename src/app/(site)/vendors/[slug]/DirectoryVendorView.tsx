import Link from 'next/link';
import { Globe, MapPin } from 'lucide-react';
import { ProductSeasonList } from '@/components/ProductSeasonList';
import { productCodeIcon } from '@/components/ProductIcon';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { MarketPhotos } from '@/components/MarketPhotos';
import { TrackedExternalLink } from '@/components/TrackedExternalLink';
import { SocialIcon } from '@/components/SocialIconLinks';
import { vendorSellsLine, vendorSellsList } from '@/components/VendorBits';
import { clean, provinceFullName, stateFullName, toSlug } from '@/lib/geo';
import { safeHighlightUrl } from '@/lib/marketHighlights';
import { vendorSchemaGraph } from '@/lib/schema';
import { vendorDescription } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';
import { SITE_FRAME } from '@/lib/ui';
import { jsonLdHtml } from '@/lib/jsonLd';
import type { NearbyMarket } from '@/lib/nearby';
import { directoryStatePath, type DirectoryVendor } from '@/lib/directoryVendors';
import { placeLabel, splitWebsite, type DirectoryProduct } from '@/lib/directoryVendorRules';

const CONTACT_LINK =
  'inline-flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/40';

const SOCIAL_NAMES: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', x: 'X' };


/** Vendor text keeps its paragraph breaks; each paragraph is cleaned on its own. */
function paragraphs(value?: string | null): string[] {
  return (value ?? '').split(/\r?\n/).map((part) => clean(part)).filter(Boolean);
}

/** Products grouped by the source's category, groups in first-seen order. */
function groupProducts(products: readonly DirectoryProduct[]): { category: string; items: DirectoryProduct[] }[] {
  const groups = new Map<string, DirectoryProduct[]>();
  for (const product of products) {
    const key = clean(product.category) || 'Other';
    groups.set(key, [...(groups.get(key) ?? []), { ...product, name: clean(product.name) || product.name }]);
  }
  return [...groups].map(([category, items]) => ({ category, items }));
}

/** The summary used for the meta description and the page's lede. */
export function directorySummary(vendor: DirectoryVendor, markets: readonly NearbyMarket[]): string {
  return vendorDescription({
    name: vendor.name,
    sells: vendorSellsList(vendor.productCodes, vendor.products.map((p) => p.name)),
    markets: markets.slice(0, 1).map((m) => ({ name: m.name, place: m.locationLine })),
  });
}

export function DirectoryVendorView({ vendor, nearbyMarkets }: { vendor: DirectoryVendor; nearbyMarkets: NearbyMarket[] }) {
  const name = clean(vendor.name);
  const place = placeLabel(vendor.city, vendor.state);
  const sells = vendorSellsLine(vendor.productCodes, vendor.products.map((p) => p.name), 8);
  const about = paragraphs(vendor.description);
  // A Facebook or Instagram page given as the website counts as that social link.
  const stateName = stateFullName(vendor.state) ?? provinceFullName(vendor.state);
  const links = splitWebsite(vendor.website, vendor.socialProfiles);
  const website = safeHighlightUrl(links.website ?? undefined);
  const seenSocial = new Set<string>();
  const socials = links.socialProfiles
    .filter((social) => (seenSocial.has(social.platform) && social.platform !== 'other' ? false : (seenSocial.add(social.platform), true)))
    .map((social) => ({ platform: social.platform, href: safeHighlightUrl(social.url) }))
    .filter((social): social is { platform: typeof social.platform; href: string } => Boolean(social.href))
    .map((social) => ({
      platform: social.platform,
      href: social.href,
      label: SOCIAL_NAMES[social.platform] ?? new URL(social.href).hostname.replace(/^www\./, ''),
    }));
  const photos = vendor.photos.map((photo) => ({ url: photo.url, width: photo.width, height: photo.height, alt: clean(photo.alt) || name }));
  const groups = groupProducts(vendor.products);
  const labels = PRODUCT_LABELS as Record<string, string | undefined>;
  const categories = vendor.productCodes.filter((code) => labels[code]).map((code) => ({ code, label: labels[code] as string, Icon: productCodeIcon(code) }));
  const facts = [
    vendor.vendorType && clean(vendor.vendorType),
    vendor.farm.isFarm && (vendor.farm.acres ? `Farm, ${vendor.farm.acres} acres` : 'Farm'),
    vendor.farm.certifiedOrganic ? 'Certified organic' : vendor.farm.organic ? 'Organic practices' : null,
    vendor.yearEstablished && `Since ${vendor.yearEstablished}`,
  ].filter((fact): fact is string => Boolean(fact));
  const analyticsProperties = { vendor_slug: vendor.slug, page_type: 'directory_vendor' };
  const summary = directorySummary(vendor, nearbyMarkets);

  const jsonLd = vendorSchemaGraph(
    {
      slug: vendor.slug,
      name,
      description: summary,
      images: photos.map((photo) => photo.url),
      website,
      socialUrls: socials.map((social) => social.href),
    },
    { siteUrl: SITE_URL },
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <div className="flex min-h-[calc(100vh-4rem)] flex-col">
        <section className="w-full bg-gradient-to-b from-green-50 to-white py-6 sm:py-8 md:py-12 dark:from-green-900/20 dark:to-zinc-950">
          <div className={SITE_FRAME}>
            <div className="flex flex-col gap-3 sm:gap-4">
              <Breadcrumbs
                items={[
                  { label: 'Vendors', href: '/vendors' },
                  ...(stateName ? [{ label: stateName, href: directoryStatePath(toSlug(stateName)) }] : []),
                  { label: name, href: `/vendors/${vendor.slug}` },
                ]}
              />
              <h1 className="bg-gradient-to-r from-green-600 to-emerald-600 bg-clip-text text-2xl font-bold tracking-tighter text-transparent sm:text-3xl md:text-4xl lg:text-5xl">
                {name}
              </h1>
              {place && (
                <p className="flex items-center gap-1.5 text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  {place}
                </p>
              )}
              {sells && <p className="max-w-[75ch] text-base text-zinc-600 sm:text-lg dark:text-zinc-400">{sells}</p>}
              {categories.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="What they sell">
                  {categories.map(({ code, label, Icon }) => (
                    <li
                      key={code}
                      className="inline-flex items-center gap-1.5 rounded-full bg-green-100 py-1 pr-3 pl-1.5 text-sm font-medium text-green-900 dark:bg-green-950/60 dark:text-green-200"
                    >
                      <span className="inline-flex size-6 items-center justify-center rounded-full bg-white text-green-700 dark:bg-zinc-900 dark:text-green-400">
                        <Icon aria-hidden="true" className="size-3.5" strokeWidth={2} />
                      </span>
                      {label}
                    </li>
                  ))}
                </ul>
              )}
              {facts.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {facts.map((fact) => (
                    <li
                      key={fact}
                      className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      {fact}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section className="w-full bg-white py-6 sm:py-8 md:py-12 dark:bg-zinc-900">
          <div className={SITE_FRAME}>
            <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr] 2xl:grid-cols-[minmax(0,1fr)_32rem] 2xl:gap-10">
              <div className="min-w-0 space-y-8 sm:space-y-10">
                {about.length > 0 && (
                  <div>
                    {about.map((paragraph, index) => (
                      <p key={index} className="mb-3 max-w-[75ch] text-sm text-zinc-600 last:mb-0 sm:text-base dark:text-zinc-400">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                )}

                {photos.length > 0 && <MarketPhotos photos={photos} marketName={name} />}

                {groups.length > 0 && (
                  <section aria-labelledby="vendor-products-heading">
                    <h2 id="vendor-products-heading" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
                      What they sell
                    </h2>

                    <ProductSeasonList groups={groups} vendorSlug={vendor.slug} />
                  </section>
                )}

                <section aria-labelledby="vendor-markets-heading">
                  <h2 id="vendor-markets-heading" className="mb-1 text-lg font-semibold tracking-tight sm:text-xl">
                    Farmers markets nearby
                  </h2>
                  <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
                    Markets close to {place || 'this business'}. We have not confirmed which ones they sell at.
                  </p>
                  {nearbyMarkets.length > 0 ? (
                    <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                      {nearbyMarkets.map((market) => (
                        <li key={market.slug} className="relative p-3 transition-colors hover:bg-zinc-50 sm:p-4 dark:hover:bg-zinc-800/50">
                          <p className="font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                            <Link
                              href={market.href}
                              className="after:absolute after:inset-0 hover:text-green-700 hover:underline dark:hover:text-green-500"
                            >
                              {market.name}
                            </Link>
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-600 dark:text-zinc-400">
                            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                            {[market.locationLine, `${Math.max(1, Math.round(market.distanceKm * 0.621371))} mi away`].filter(Boolean).join(' · ')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">No markets listed nearby yet.</p>
                  )}
                </section>
              </div>

              <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
                {(website || socials.length > 0) && (
                  <section aria-labelledby="vendor-contact-heading" className="rounded-2xl border border-zinc-200 p-3 sm:p-4 dark:border-zinc-800">
                    <h2 id="vendor-contact-heading" className="mb-2 px-3 text-lg font-semibold tracking-tight">
                      Find them online
                    </h2>
                    <ul className="space-y-0.5">
                      {website && (
                        <li>
                          <TrackedExternalLink
                            href={website}
                            target="_blank"
                            rel="noopener noreferrer nofollow ugc"
                            className={CONTACT_LINK}
                            eventName="Vendor Website Opened"
                            eventProperties={{ ...analyticsProperties, destination_host: new URL(website).hostname }}
                          >
                            <Globe aria-hidden="true" className="size-4 shrink-0" />
                            <span className="truncate">{new URL(website).hostname.replace(/^www\./, '')}</span>
                          </TrackedExternalLink>
                        </li>
                      )}
                      {socials.map((social) => (
                        <li key={social.href}>
                          <TrackedExternalLink
                            href={social.href}
                            target="_blank"
                            rel="noopener noreferrer nofollow ugc"
                            className={CONTACT_LINK}
                            eventName="Vendor Social Profile Opened"
                            eventProperties={{ ...analyticsProperties, destination_host: new URL(social.href).hostname }}
                          >
                            {social.platform === 'other' ? (
                              <Globe aria-hidden="true" className="size-4 shrink-0" />
                            ) : (
                              <SocialIcon platform={social.platform} className="size-4 shrink-0" />
                            )}
                            <span className="truncate">{social.label}</span>
                          </TrackedExternalLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section aria-labelledby="vendor-claim-heading" className="rounded-2xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/30">
                  <h2 id="vendor-claim-heading" className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    Is this your business?
                  </h2>
                  <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                    Claim this page to update it, add your markets and tell shoppers what you are bringing each week. It is free.
                  </p>
                  <Link
                    href={`/vendors/${vendor.slug}/claim`}
                    rel="nofollow"
                    className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-500"
                  >
                    Claim this page
                  </Link>
                </section>
              </aside>
            </div>

            <p className="mt-10 max-w-[75ch] text-xs text-zinc-500 dark:text-zinc-500">
              This listing comes from a public vendor directory and has not been updated by the business. Details may be out of date.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}

