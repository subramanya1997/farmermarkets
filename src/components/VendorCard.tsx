import Image from 'next/image';
import Link from 'next/link';
import { Camera, MapPin, Sprout, Tractor } from 'lucide-react';
import { ProductCodeIcon, productCodeIcon } from '@/components/ProductIcon';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { vendorSellsLine } from '@/components/VendorBits';
import { clean } from '@/lib/geo';
import type { VendorCardData } from '@/lib/directoryVendors';

const labels = PRODUCT_LABELS as Record<string, string | undefined>;

/**
 * A vendor in a listing grid: a photo (or a big icon for what they sell),
 * the name and place, what they sell in words, and icon chips for the broad
 * categories. The whole card is one link to the vendor's page.
 */
export function VendorCard({ vendor }: { vendor: VendorCardData }) {
  const name = clean(vendor.name);
  const sells = vendorSellsLine([], vendor.productNames, 4) || vendorSellsLine(vendor.productCodes, [], 4) || clean(vendor.vendorType ?? '');
  const more = vendor.productCount - Math.min(vendor.productNames.length, 4);
  const chips = vendor.productCodes.filter((code) => labels[code]).slice(0, 4);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900">
      <div className="relative aspect-[4/3] bg-green-50 dark:bg-green-950/40">
        {vendor.cover ? (
          <Image
            src={vendor.cover.url}
            alt=""
            fill
            sizes="(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <ProductCodeIcon code={vendor.productCodes[0] ?? ''} aria-hidden="true" strokeWidth={1.5} className="absolute inset-0 m-auto size-14 text-green-700/70 dark:text-green-400/70" />
        )}
        {vendor.photoCount > 1 && (
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white">
            <Camera aria-hidden="true" className="size-3" />
            {vendor.photoCount}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <h3 className="font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
          <Link href={`/vendors/${vendor.slug}`} className="after:absolute after:inset-0 group-hover:text-green-700 dark:group-hover:text-green-400">
            {name}
          </Link>
        </h3>
        {vendor.place && (
          <p className="inline-flex items-center gap-1 text-sm text-zinc-600 dark:text-zinc-400">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {vendor.place}
          </p>
        )}
        {sells && (
          <p className="line-clamp-2 text-sm text-zinc-700 dark:text-zinc-300">
            {sells}
            {more > 0 && <span className="text-zinc-500 dark:text-zinc-400"> and {more} more</span>}
          </p>
        )}
        {(chips.length > 0 || vendor.organic || vendor.isFarm) && (
          <ul className="mt-auto flex flex-wrap gap-1.5 pt-1.5">
            {chips.map((code) => {
              const ChipIcon = productCodeIcon(code);
              return (
                <li
                  key={code}
                  className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-950/50 dark:text-green-300"
                >
                  <ChipIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                  {labels[code]}
                </li>
              );
            })}
            {vendor.organic && (
              <li className="inline-flex items-center gap-1 rounded-full border border-green-200 px-2 py-0.5 text-xs font-medium text-green-800 dark:border-green-900 dark:text-green-300">
                <Sprout aria-hidden="true" className="size-3.5" />
                Organic
              </li>
            )}
            {vendor.isFarm && !vendor.organic && (
              <li className="inline-flex items-center gap-1 rounded-full border border-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
                <Tractor aria-hidden="true" className="size-3.5" />
                Farm
              </li>
            )}
          </ul>
        )}
      </div>
    </article>
  );
}

/** The grid every vendor list uses. */
export function VendorGrid({ vendors }: { vendors: VendorCardData[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
      {vendors.map((vendor) => (
        <li key={vendor.slug}>
          <VendorCard vendor={vendor} />
        </li>
      ))}
    </ul>
  );
}
