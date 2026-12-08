'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser, type ActionResult } from '@/lib/organizer';
import { answerTeamInvite } from '@/lib/teams';

/** Accept or decline a team invitation sent to the signed-in account's email. */
export async function answerTeamInviteAction(inviteId: string, accept: boolean): Promise<ActionResult & { slug?: string }> {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false, error: 'Your session ended. Sign in again to continue.' };
  const result = await answerTeamInvite(user, String(inviteId), accept === true);
  if (result.ok) revalidatePath('/dashboard', 'layout');
  return result;
}
