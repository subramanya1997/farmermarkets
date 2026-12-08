'use server';

/**
 * Server actions for an organizer's messages to vendors. The session is
 * re-checked here; src/lib/marketMessages.ts checks that the account manages
 * the market and works out the recipients itself.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { sendMarketMessage, type MessageActionResult } from '@/lib/marketMessages';

export async function sendMessageAction(
  slug: string,
  input: { subject: string; body: string; audience: unknown; starter?: string },
): Promise<MessageActionResult> {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false, error: 'Your session ended. Sign in again to continue.' };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const result = await sendMarketMessage(user, market, {
    subject: input?.subject,
    body: input?.body,
    audience: input?.audience,
    starter: input?.starter,
  });
  if (result.ok) {
    revalidatePath(`/dashboard/markets/${market.slug}/messages`, 'layout');
    revalidatePath('/vendor', 'layout');
  }
  return result;
}
