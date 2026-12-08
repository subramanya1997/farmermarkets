'use server';

/** Admin controls over organizer messages. Each action re-checks that the caller is an admin; src/lib/marketMessages.ts checks again. */
import { revalidatePath } from 'next/cache';
import { getSessionUser, isAdmin } from '@/lib/organizer';
import { setMarketSendingPaused, type MessageActionResult } from '@/lib/marketMessages';

export async function setMarketSendingPausedAction(marketId: string, paused: boolean, reason?: string): Promise<MessageActionResult> {
  const user = await getSessionUser();
  if (!isAdmin(user)) return { ok: false, error: 'Not allowed.' };
  const result = await setMarketSendingPaused(user!, String(marketId), Boolean(paused), typeof reason === 'string' ? reason : undefined);
  if (result.ok) {
    revalidatePath('/admin/messages', 'layout');
    revalidatePath('/dashboard', 'layout');
  }
  return result;
}
