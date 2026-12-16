import { NextResponse } from 'next/server';
import { botAuthorized } from '@/lib/botAuth';
import { UNAUTHORIZED, noStore, serverError } from '@/lib/botRoute';
import { botReviewQueue } from '@/lib/reviewBot';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/bot/review-queue
 *
 * Everything waiting in /admin/review, with enough detail to judge each item.
 * It holds account names and emails, so it is never cached. Authorized by
 * `Authorization: Bearer $ORGANIZER_BOT_TOKEN`; see docs/review-bot.md.
 */
export async function GET(request: Request) {
  if (!botAuthorized(request)) return noStore(UNAUTHORIZED());
  try {
    return noStore(NextResponse.json(await botReviewQueue()));
  } catch (error) {
    return noStore(serverError(error, 'Bot review queue'));
  }
}
