import { NextResponse } from 'next/server';
import { getAllStateParams, getStatePageData } from '@/lib/statePage';
import type { StateMapPointRow } from '@/lib/stateMapPoints';

/**
 * The dots on a state hub's map, one row per market.
 *
 * They used to travel inside the page: 600 markets in California made a
 * quarter of what a reader had to download before the page could open. The
 * map now asks for them here once it is about to be seen (`LazyPlacesMap`),
 * alongside its own code, which takes longer to arrive than they do.
 *
 * Built with the site, one file per state, and refreshed on the page's own
 * schedule. A slug that is not a state has no file.
 */
export const revalidate = 86400;
export const dynamicParams = false;

export async function generateStaticParams() {
  return getAllStateParams();
}

export async function GET(_request: Request, { params }: { params: Promise<{ state: string }> }) {
  const { state } = await params;
  const data = await getStatePageData(state);
  if (!data) return NextResponse.json({ error: 'Unknown state' }, { status: 404 });
  const rows: StateMapPointRow[] = data.mapPoints.map((point) => [point.slug, point.name, point.city, point.lat, point.lon]);
  return NextResponse.json(rows);
}
