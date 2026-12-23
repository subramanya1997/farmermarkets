import { NextRequest, NextResponse } from 'next/server';
import { vendorMapProfiles } from '@/lib/vendorMap';
import { NEAR_VENDOR_KM, searchDirectoryVendors } from '@/lib/directoryVendors';
import { vendorSearchOptions } from '@/lib/vendorSearchParams';

export const runtime = 'nodejs';

/**
 * GET /api/vendors/search?q=&lat=&lon=&bbox=w,s,e,n&codes=a,b&organic=1&sort=&offset=&limit=
 *
 * The vendor explorer's results: listed directory vendors matching the words
 * and filters, nearest first when a position is given. The browser rounds
 * coordinates to two decimals, so nearby readers share a cached answer.
 */
export async function GET(request: NextRequest) {
  try {
    const options = vendorSearchOptions(request.nextUrl.searchParams);
    const [result, owners] = await Promise.all([
      searchDirectoryVendors(options),
      options.bbox && !options.offset ? vendorMapProfiles(options) : [],
    ]);
    if (owners.length) {
      const cards = owners.map(({ card }) => card);
      result.total += cards.length;
      result.near += cards.filter((card) => card.distanceKm !== null && card.distanceKm <= NEAR_VENDOR_KM).length;
      result.vendors = [...cards, ...result.vendors]
        .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
        .slice(0, options.limit ?? 48);
    }
    return NextResponse.json(result, { headers: { 'Cache-Control': options.bbox ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600' : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch (error) {
    console.error('Vendor search failed:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
