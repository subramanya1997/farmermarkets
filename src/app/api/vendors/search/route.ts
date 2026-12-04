import { NextRequest, NextResponse } from 'next/server';
import { searchDirectoryVendors } from '@/lib/directoryVendors';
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
    const result = await searchDirectoryVendors(vendorSearchOptions(request.nextUrl.searchParams));
    return NextResponse.json(result, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600' } });
  } catch (error) {
    console.error('Vendor search failed:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
