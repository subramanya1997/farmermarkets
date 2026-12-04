import { NextResponse } from 'next/server';
import { DatabaseUnavailableError } from '@/db';
import { botAuthorized } from '@/lib/botAuth';
import { collectBotStats } from '@/lib/botStatsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * GET /api/bot/stats
 *
 * Live totals for operators, listing edits and vendors, the public listing
 * of each claimed market, and when the official data was last refreshed.
 * Read only, and no emails, account names or tokens. Authorized by
 * `Authorization: Bearer $ORGANIZER_BOT_TOKEN`, the same check as
 * POST /api/bot/organizer-access; see docs/organizer-bot.md.
 */
export async function GET(request: Request) {
  if (!botAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }
  try {
    return NextResponse.json(await collectBotStats(), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) {
      return NextResponse.json({ error: 'Database unavailable. Try again later.' }, { status: 503, headers: NO_STORE });
    }
    console.error('Bot stats failed:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500, headers: NO_STORE });
  }
}
