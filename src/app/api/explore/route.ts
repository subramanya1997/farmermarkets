import { after, NextRequest, NextResponse } from 'next/server';
import { getImageProps } from 'next/image';
import { explorerRefresh, getExplorerRecords } from '@/app/api/markets/data';
import { EAGER_PHOTO_CARDS, firstScreen, roundCoordinate, type FirstScreen } from '@/lib/exploreFirstScreen';
import { CARD_PHOTO_SIZES, marketCardData } from '@/lib/marketCard';

export const runtime = 'nodejs';

/**
 * GET /api/explore?lat=..&lon=..
 *
 * Page one of the market explorer for a reader at that point: 36 cards in
 * the recommended order, the total, and how many markets are within reach.
 * Without coordinates, the richest listings first. The browser rounds the
 * coordinates to two decimals, so one town is one cache entry.
 */

/**
 * The first cards' photos exactly as `MarketCardView` will request them
 * (same component code, same `sizes`), for the page to preload.
 */
function eagerPhotos(screen: FirstScreen): NonNullable<FirstScreen['eagerPhotos']> {
  const photos: NonNullable<FirstScreen['eagerPhotos']> = [];
  for (const market of screen.markets.slice(0, EAGER_PHOTO_CARDS)) {
    const cover = marketCardData(market).cover;
    if (!cover) continue;
    const { props } = getImageProps({ src: cover.url, alt: '', fill: true, sizes: CARD_PHOTO_SIZES });
    if (props.srcSet && props.sizes) photos.push({ srcSet: props.srcSet, sizes: props.sizes });
  }
  return photos;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const latParam = params.get('lat');
  const lonParam = params.get('lon');
  const hasPoint = latParam !== null || lonParam !== null;
  const lat = Number(latParam);
  const lon = Number(lonParam);

  if (
    hasPoint &&
    (latParam === null ||
      lonParam === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180)
  ) {
    return NextResponse.json(
      { error: 'lat must be between -90 and 90 and lon must be between -180 and 180' },
      { status: 400 }
    );
  }

  try {
    const { records, complete } = await getExplorerRecords();
    const refresh = explorerRefresh();
    if (refresh) after(() => refresh);
    const origin = hasPoint ? { lat: roundCoordinate(lat), lon: roundCoordinate(lon) } : null;
    const screen = firstScreen(records, origin);
    return NextResponse.json({ ...screen, eagerPhotos: eagerPhotos(screen) }, {
      // A list built while the database was not answering lacks organizer
      // edits and photos: fine for this reader, never to be kept for the next.
      headers: {
        'Cache-Control': complete ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' : 'no-store',
      },
    });
  } catch (error) {
    console.error('Error building the explorer first screen:', error);
    return NextResponse.json({ error: 'Failed to load markets' }, { status: 500 });
  }
}
