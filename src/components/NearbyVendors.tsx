import Image from 'next/image';
import Link from 'next/link';
import { productCodeIcon } from '@/components/ProductIcon';
import { vendorSellsLine } from '@/components/VendorBits';
import { clean } from '@/lib/geo';
import type { NearbyDirectoryVendor } from '@/lib/directoryVendors';

/**
 * Vendors whose listing places them near this market. Distance only: the
 * heading and the note say so, because nothing tells us they sell here.
 * Vendors the market confirmed are shown in the Vendors section above.
 */
export function NearbyVendors({ vendors, marketName }: { vendors: NearbyDirectoryVendor[]; marketName: string }) {
  if (!vendors.length) return null;
  return (
    <section aria-labelledby="nearby-vendors-heading" className="mt-8 sm:mt-10">
      <h2 id="nearby-vendors-heading" className="mb-1 text-lg font-semibold tracking-tight sm:text-xl">
        Local vendors near this market
      </h2>
      <p className="mb-3 max-w-[75ch] text-sm text-zinc-600 dark:text-zinc-400">
        Farms and makers based within about 15 miles of {marketName}. Not a list of who sells here.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {vendors.map((vendor) => {
          const sells = vendorSellsLine(vendor.productCodes, [], 3) || clean(vendor.vendorType ?? '');
          const miles = Math.max(1, Math.round(vendor.distanceKm * 0.621371));
          const Icon = productCodeIcon(vendor.productCodes[0] ?? '');
          return (
            <li
              key={vendor.slug}
              className="relative flex gap-3 rounded-2xl border border-zinc-200 p-3 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
            >
              <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-green-50 dark:bg-green-950/40">
                {vendor.cover ? (
                  <Image src={vendor.cover.url} alt="" fill sizes="64px" className="object-cover" />
                ) : (
                  <Icon aria-hidden="true" strokeWidth={1.75} className="absolute inset-0 m-auto size-7 text-green-700 dark:text-green-400" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                  <Link
                    href={`/vendors/${vendor.slug}`}
                    className="after:absolute after:inset-0 hover:text-green-700 hover:underline dark:hover:text-green-500"
                  >
                    {clean(vendor.name)}
                  </Link>
                </p>
                {sells && <p className="mt-0.5 line-clamp-1 text-sm text-zinc-600 dark:text-zinc-400">{sells}</p>}
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {[vendor.place, `${miles} mi away`].filter(Boolean).join(' · ')}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
