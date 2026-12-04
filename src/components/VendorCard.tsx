import Image from 'next/image';
import Link from 'next/link';
import { Camera, Leaf, MapPin, Sprout, Tractor } from 'lucide-react';
import { ProductCodeIcon, productCodeIcon } from '@/components/ProductIcon';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { lowerFirst, vendorSellsLine } from '@/components/VendorBits';
import { clean } from '@/lib/geo';
import { cn } from '@/lib/utils';
import type { VendorCardData } from '@/lib/directoryVendors';

const labels = PRODUCT_LABELS as Record<string, string | undefined>;

/**
 * Tile colors for a vendor without a photo, by what they mainly sell, so a
 * grid of them reads as designed and varied rather than as missing pictures.
 */
const TILE: Record<string, string> = {
  fresh_produce: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  herbs: 'bg-lime-50 text-lime-800 dark:bg-lime-950/50 dark:text-lime-300',
  flowers: 'bg-pink-50 text-pink-800 dark:bg-pink-950/40 dark:text-pink-300',
  baked_goods: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  honey: 'bg-yellow-50 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300',
  preserves: 'bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
  prepared_food: 'bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
  meat: 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
  eggs: 'bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300',
  dairy: 'bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  wine: 'bg-purple-50 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300',
  crafts: 'bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300',
};
const TILE_DEFAULT = 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';

/** "Vang's Garden" -> "VG"; one word gives one letter. */
function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words[1]?.[0] ?? '') : '')).toUpperCase();
}

function list(words: string[]): string {
  const out = words.map((w, i) => (i === 0 ? w : lowerFirst(w)));
  return out.length <= 1 ? (out[0] ?? '') : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`;
}

/**
 * A vendor in a listing grid: a photo (or a colored tile with their initials
 * and what they sell), the name and place, what they sell in words, and what
 * is in season this month. A compact row on phones, a card from `sm` up. The
 * whole thing is one link to the vendor's page.
 */
export function VendorCard({ vendor, row = false }: { vendor: VendorCardData & { distanceKm?: number | null }; /** Always the compact row, e.g. beside a map. */ row?: boolean }) {
  const name = clean(vendor.name);
  const sells = vendorSellsLine([], vendor.productNames, 4) || vendorSellsLine(vendor.productCodes, [], 4) || clean(vendor.vendorType ?? '');
  const more = vendor.productCount - Math.min(vendor.productNames.length, 4);
  const codes = vendor.productCodes.filter((code) => labels[code]);
  const miles = typeof vendor.distanceKm === 'number' ? Math.max(1, Math.round(vendor.distanceKm * 0.621371)) : null;
  const inSeason = list(vendor.inSeason.map((n) => clean(n)).filter(Boolean));

  return (
    <article className={cn('group relative flex h-full overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900', !row && 'sm:flex-col')}>
      <div className={cn('relative w-28 shrink-0', !row && 'sm:aspect-[4/3] sm:w-auto', vendor.cover ? 'bg-zinc-100 dark:bg-zinc-800' : (TILE[codes[0] ?? ''] ?? TILE_DEFAULT))}>
        {vendor.cover ? (
          <Image
            src={vendor.cover.url}
            alt=""
            fill
            sizes="(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 112px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <span className={cn('text-3xl font-semibold tracking-tight', !row && 'sm:text-5xl')}>{initials(name)}</span>
            <span className="flex gap-2 opacity-80">
              {(codes.length ? codes.slice(0, 3) : ['']).map((code) => (
                <ProductCodeIcon key={code} code={code} className="size-4 sm:size-5" strokeWidth={1.75} />
              ))}
            </span>
          </div>
        )}
        {vendor.photoCount > 1 && (
          <span className={cn('absolute right-2 bottom-2 hidden items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white', !row && 'sm:inline-flex')}>
            <Camera aria-hidden="true" className="size-3" />
            {vendor.photoCount}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3 sm:gap-1.5 sm:p-4">
        <h3 className="leading-snug font-semibold text-zinc-900 dark:text-zinc-50">
          <Link href={`/vendors/${vendor.slug}`} className="after:absolute after:inset-0 group-hover:text-green-700 dark:group-hover:text-green-400">
            {name}
          </Link>
        </h3>
        {(vendor.place || miles !== null) && (
          <p className="inline-flex items-center gap-1 text-sm text-zinc-600 dark:text-zinc-400">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{[vendor.place, miles !== null ? `${miles.toLocaleString()} mi away` : ''].filter(Boolean).join(' · ')}</span>
          </p>
        )}
        {inSeason && (
          <p className="flex min-w-0 items-start gap-1 text-sm font-medium text-green-800 dark:text-green-300">
            <Leaf aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 truncate">In season: {inSeason}</span>
          </p>
        )}
        {sells && (
          <p className={cn('text-sm text-zinc-700 dark:text-zinc-300', inSeason ? 'line-clamp-1' : 'line-clamp-2')}>
            {sells}
            {more > 0 && <span className="text-zinc-500 dark:text-zinc-400"> and {more} more</span>}
          </p>
        )}
        {(codes.length > 0 || vendor.organic || vendor.isFarm) && (
          <ul className={cn('mt-auto hidden flex-wrap gap-1.5 pt-1.5', !row && 'sm:flex')}>
            {codes.slice(0, 4).map((code) => {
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
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
      {vendors.map((vendor) => (
        <li key={vendor.slug}>
          <VendorCard vendor={vendor} />
        </li>
      ))}
    </ul>
  );
}
