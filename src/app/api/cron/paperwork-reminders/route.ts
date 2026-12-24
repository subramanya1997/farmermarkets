/**
 * The daily vendor paperwork job (`crons` in vercel.json): emails vendors
 * whose documents reach 30 days, 7 days or the day they expire, and on
 * Mondays sends each market's organizers a digest of what is expiring.
 * Also checks nearby openings for vendors who opted in to in-app alerts.
 *
 * Vercel calls it with `Authorization: Bearer $CRON_SECRET`; anything else
 * gets a 401, and with no secret configured (or one under 32 characters)
 * the route refuses everyone. Running it again is harmless: every email is
 * claimed in `compliance_reminders` first (src/lib/compliance.ts).
 *
 * Outside production, `?date=YYYY-MM-DD` runs it as if it were that day and
 * `?digest=force` sends the digest on any weekday, for local testing.
 */
import { NextResponse } from 'next/server';
import { bearerTokenMatches } from '@/lib/botRequests';
import { runPaperworkReminders } from '@/lib/compliance';
import { runVendorMarketAlerts } from '@/lib/vendorMarketAlerts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!bearerTokenMatches(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const options: Parameters<typeof runPaperworkReminders>[0] = {};
  if (process.env.NODE_ENV !== 'production') {
    const params = new URL(request.url).searchParams;
    const date = params.get('date');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) options.today = date;
    const digest = params.get('digest');
    if (digest === 'force' || digest === 'skip') options.digest = digest;
  }
  try {
    const [reminders, openings] = await Promise.allSettled([
      runPaperworkReminders(options),
      runVendorMarketAlerts({ today: options.today }),
    ]);
    if (reminders.status === 'rejected') throw reminders.reason;
    if (openings.status === 'rejected') throw openings.reason;
    const run = { ...reminders.value, marketAlerts: openings.value };
    console.info('[paperwork reminders]', JSON.stringify(run));
    return NextResponse.json({ ok: true, ...run }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Paperwork reminders failed:', error);
    return NextResponse.json({ ok: false, error: 'Reminder run failed' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
