import { NextRequest, NextResponse } from 'next/server';
import {
  VENDOR_POINTS_PER_PART,
  getDirectoryVendorPoints,
  type VendorPoint,
  type VendorSearchOptions,
} from '@/lib/directoryVendors';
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
type PointsAnswer = { points: VendorPoint[]; more: boolean };

/**
 * The unfiltered parts, kept in this server for as long as the CDN may keep
 * them. Each is twenty thousand rows read past an offset, the same for every
 * reader, so the database is asked once per part rather than once per miss.
 */
const PART_TTL_MS = 5 * 60 * 1000;
const parts = new Map<number, { at: number; answer: Promise<PointsAnswer> }>();

async function readPoints(opts: VendorSearchOptions, part: number, filtered: boolean): Promise<PointsAnswer> {
  const [directory, owners] = await Promise.all([
    getDirectoryVendorPoints({ ...opts, part }),
    part === 0 ? vendorMapProfiles({ ...opts, bbox: undefined }) : [],
  ]);
  const points = [...owners.map(({ point }) => point), ...directory];
  return { points, more: !filtered && directory.length === VENDOR_POINTS_PER_PART };
}

function unfilteredPart(opts: VendorSearchOptions, part: number): Promise<PointsAnswer> {
  const kept = parts.get(part);
  if (kept && Date.now() - kept.at < PART_TTL_MS) return kept.answer;
  const answer = readPoints(opts, part, false);
  const entry = { at: Date.now(), answer };
  parts.set(part, entry);
  // A failed read is not an answer: the next request asks again.
  answer.catch(() => {
    if (parts.get(part) === entry) parts.delete(part);
  });
  return answer;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const part = Math.min(20, Math.max(0, Math.floor(Number(params.get('part')) || 0)));
  try {
    const opts = vendorSearchOptions(params);
    const filtered = Boolean(opts.q?.trim() || opts.codes?.length || opts.organic);
    const answer = await (filtered ? readPoints(opts, part, true) : unfilteredPart(opts, part));
    return NextResponse.json(answer, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400' },
    });
  } catch (error) {
    console.error('Vendor points failed:', error);
    return NextResponse.json({ error: 'Could not load the map' }, { status: 500 });
  }
}
