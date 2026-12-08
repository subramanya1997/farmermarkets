import { NextResponse } from 'next/server';
import { marketService } from '../../data';
import { publicStallMap } from '@/lib/stalls';

export const runtime = 'nodejs';

/**
 * GET /api/markets/[slug]/stalls
 *
 * The public stall map of one market: its rows and stalls, and who stands
 * where on the next few market days. Fetched by the browser from the static
 * market page, so that page never has to render per request. Cached at the
 * CDN for a minute; a change an organizer or vendor makes shows within that.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return NextResponse.json({ error: 'Market not found' }, { status: 404 });
  try {
    const market = await marketService.getMarketBySlug(slug);
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 });
    const data = await publicStallMap(market);
    return NextResponse.json(
      { data },
      { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (error) {
    console.error('Stall map failed:', error);
    return NextResponse.json({ error: 'Could not load the stall map' }, { status: 500 });
  }
}
