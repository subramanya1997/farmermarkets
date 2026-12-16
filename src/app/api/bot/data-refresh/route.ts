import { NextResponse } from 'next/server';
import { botAuthorized } from '@/lib/botAuth';
import { UNAUTHORIZED, noStore } from '@/lib/botRoute';
import { buildDataRefreshStatus } from '@/lib/dataRefreshStatus';
import governmentManifest from '../../../../../data/sources/government_markets.manifest.json';
import legacyManifest from '../../../../../data/sources/legacy_markets.manifest.json';
import refreshRuns from '../../../../../data/sources/refresh_runs.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/bot/data-refresh
 *
 * When the official and USDA data was last refreshed, the last error, and
 * each source's date and listing count, as of the current deploy (every
 * logged run deploys). Reads committed files only, no database. Authorized by
 * `Authorization: Bearer $ORGANIZER_BOT_TOKEN`; see docs/review-bot.md.
 */
export async function GET(request: Request) {
  if (!botAuthorized(request)) return noStore(UNAUTHORIZED());
  return noStore(
    NextResponse.json(buildDataRefreshStatus({ government: governmentManifest, legacy: legacyManifest, log: refreshRuns, now: new Date() })),
  );
}
