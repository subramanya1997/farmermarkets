'use server';

/** A vendor's own switch for one market's email. The session is re-checked; src/lib/marketMessages.ts checks the market is one of theirs. */
import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/organizer';
import { setMarketEmail, type MessageActionResult } from '@/lib/marketMessages';

export async function setMarketEmailAction(marketId: string, emailOn: boolean): Promise<MessageActionResult> {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false, error: 'Your session ended. Sign in again to continue.' };
  const result = await setMarketEmail(user, String(marketId), Boolean(emailOn));
  if (result.ok) revalidatePath('/vendor/messages', 'layout');
  return result;
}
