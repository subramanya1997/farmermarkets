'use server';

import { redirect } from 'next/navigation';
import { DatabaseUnavailableError } from '@/db';
import { stopMarketEmailByToken } from '@/lib/marketMessages';

/**
 * The "Stop these emails" button. The token is the authorization, so no
 * sign-in; unknown tokens get the same answer as known ones. One-click
 * unsubscribe from mail clients posts to /api/vendor/market-unsubscribe.
 */
export async function stopMarketEmailsAction(token: string): Promise<void> {
  let done = true;
  try {
    await stopMarketEmailByToken(String(token));
  } catch (error) {
    if (!(error instanceof DatabaseUnavailableError)) throw error;
    done = false;
  }
  redirect(`/market-emails?status=${done ? 'stopped' : 'unavailable'}`);
}
