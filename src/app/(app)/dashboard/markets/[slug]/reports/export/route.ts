/**
 * A market's report tables as CSV downloads, and everything at once as a
 * zip (`?table=all`). Layouts do not wrap route handlers, so this checks the
 * session itself; src/lib/marketSales.ts answers null to anyone who does not
 * manage the market, which becomes the same 404 as an unknown market.
 */
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { isCsvTable, marketCsv, marketExportZip } from '@/lib/marketSales';
import { usToday } from '@/lib/offeringDays';
import { resolveRange } from '@/lib/salesRules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getSessionUser();
  if (!user?.emailVerified) return NOT_FOUND();
  const market = await getPublishedMarket(slug);
  if (!market) return NOT_FOUND();

  const url = new URL(request.url);
  const table = url.searchParams.get('table') ?? '';
  const today = usToday().to;
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };

  if (table === 'all') {
    const bundle = await marketExportZip(user, market, today);
    if (!bundle) return NOT_FOUND();
    return new Response(bundle.zip as BodyInit, {
      headers: { ...headers, 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${bundle.filename}"` },
    });
  }

  if (!isCsvTable(table)) return NOT_FOUND();
  const range = resolveRange({ range: url.searchParams.get('range'), from: url.searchParams.get('from'), to: url.searchParams.get('to') }, today);
  const file = await marketCsv(user, market, table, range);
  if (!file) return NOT_FOUND();
  // A byte order mark so spreadsheets read accented names correctly.
  return new Response(`﻿${file.csv}`, {
    headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file.filename}"` },
  });
}
