'use server';

import { getSessionUser } from '@/lib/organizer';
import { acceptRosterInvite } from '@/lib/rosterInvites';

/** A vendor accepts a market's roster invitation. Nothing exists for them before this. */
export async function acceptRosterInviteAction(token: string, input: unknown) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false as const, error: 'Your session ended. Sign in again to continue.' };
  return acceptRosterInvite(user, String(token).slice(0, 80), input);
}
