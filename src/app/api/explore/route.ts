import { after, NextRequest, NextResponse } from 'next/server';
import { explorerRefresh, getExplorerRecords } from '@/app/api/markets/data';
import { explorerScreen, parseExplorerParams } from '@/lib/explorerQuery';

export const runtime = 'nodejs';

/**
 * GET /api/explore?lat=..&lon=..
 * GET /api/explore?lat=..&lon=..&q=honey&f=snap,today&day=Saturday&sort=name&page=2
 *
 * One page of the market explorer for a reader at that point: 36 cards, the
 * number of matches, and how many of them are within reach. With nothing but
 * coordinates it is the opening view, in the recommended order; without
 * coordinates, the richest listings first. The browser rounds the
 * coordinates to two decimals and spells each view one way
 * (`explorerScreenUrl`), so one town asking one thing is one cache entry.
 *
 * The explorer pages are normally rendered with the opening view already in
 * them (src/lib/explorerInitial.ts). The browser asks here when it learns the
 * reader's place only after the page has loaded, and for a search, filter,
 * sort or page change made before it holds the whole dataset.
 */

export async function GET(request: NextRequest) {
  const asked = parseExplorerParams(request.nextUrl.searchParams);
  if (!asked.ok) return NextResponse.json({ error: asked.error }, { status: 400 });

  try {
    const { records, complete } = await getExplorerRecords();
    const refresh = explorerRefresh();
    if (refresh) after(() => refresh);
    return NextResponse.json(explorerScreen(records, asked.origin, asked.query), {
      // A list built while the database was not answering lacks organizer
      // edits and photos: fine for this reader, never to be kept for the next.
      headers: {
        'Cache-Control': complete ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' : 'no-store',
      },
    });
  } catch (error) {
    console.error('Error building an explorer screen:', error);
    return NextResponse.json({ error: 'Failed to load markets' }, { status: 500 });
  }
}
