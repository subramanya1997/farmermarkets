import { NextRequest, NextResponse } from 'next/server';
import { VENDOR_POINTS_PER_PART, getDirectoryVendorPoints } from '@/lib/directoryVendors';
import { vendorMapProfiles } from '@/lib/vendorMap';
import { vendorSearchOptions } from '@/lib/vendorSearchParams';

export const runtime = 'nodejs';

/**
 * GET /api/vendors/points?part=0            every located vendor, in parts
 * GET /api/vendors/points?q=&codes=&organic= up to 5,000 matching dots
 *
 * The vendor map's dots as compact [slug, name, lat, lon] rows. `more` says
 * whether another part follows.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const part = Math.min(20, Math.max(0, Math.floor(Number(params.get('part')) || 0)));
  try {
    const opts = vendorSearchOptions(params);
    const filtered = Boolean(opts.q?.trim() || opts.codes?.length || opts.organic);
    const [directory, owners] = await Promise.all([
      getDirectoryVendorPoints({ ...opts, part }),
      part === 0 ? vendorMapProfiles({ ...opts, bbox: undefined }) : [],
    ]);
    const points = [...owners.map(({ point }) => point), ...directory];
    return NextResponse.json(
      { points, more: !filtered && directory.length === VENDOR_POINTS_PER_PART },
      { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400' } },
    );
  } catch (error) {
    console.error('Vendor points failed:', error);
    return NextResponse.json({ error: 'Could not load the map' }, { status: 500 });
  }
}
