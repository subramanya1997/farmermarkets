import { NextResponse } from 'next/server';
import { marketService } from '../../data';
import { publicHereToday } from '@/lib/stalls';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** A correction to a check-in should be visible on the next request. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return NextResponse.json({ error: 'Market not found' }, { status: 404, headers });
  try {
    // Dataset markets need no heavy organizer or vendor overlay for this feed.
    const market = await marketService.getBaseMarketBySlug(slug) ?? await marketService.getMarketBySlug(slug);
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404, headers });
    return NextResponse.json({ vendors: await publicHereToday(market) }, { headers });
  } catch {
    return NextResponse.json({ error: 'Check-ins unavailable' }, { status: 503, headers });
  }
}
