import { NextResponse } from 'next/server';
import { botAuthorized } from '@/lib/botAuth';
import { UNAUTHORIZED, botError, invalid, noStore, serverError } from '@/lib/botRoute';
import { decideForBot } from '@/lib/reviewBot';
import { reviewDecisionBody } from '@/lib/reviewBotRequests';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/bot/review/decide
 *
 * Approves or denies one item from GET /api/bot/review-queue, exactly as the
 * buttons in /admin/review do: the same checks, emails and notifications,
 * recorded as `ops-bot`. Authorized by
 * `Authorization: Bearer $ORGANIZER_BOT_TOKEN`; see docs/review-bot.md.
 */
export async function POST(request: Request) {
  if (!botAuthorized(request)) return noStore(UNAUTHORIZED());

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore(botError(400, 'Send a JSON body.'));
  }
  const parsed = reviewDecisionBody.safeParse(body);
  if (!parsed.success) return noStore(invalid(parsed.error));

  try {
    const result = await decideForBot(parsed.data);
    if (!result.ok) return noStore(botError(result.status, result.error, result.item ? { item: result.item } : {}));
    return noStore(NextResponse.json(result));
  } catch (error) {
    return noStore(serverError(error, 'Bot review decision'));
  }
}
