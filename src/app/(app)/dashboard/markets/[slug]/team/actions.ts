'use server';

/**
 * Server actions for a market's team. Each one re-checks the session;
 * src/lib/teams.ts checks the role and keeps at least one owner.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser, type ActionResult } from '@/lib/organizer';
import { changeTeamRole, inviteTeammate, removeTeamMember, resendTeamInvite, revokeTeamInvite, transferOwnership } from '@/lib/teams';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

function refresh() {
  // The team shows in the sidebar, the overview and the team page.
  revalidatePath('/dashboard', 'layout');
}

export async function inviteTeammateAction(slug: string, email: string, role: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await inviteTeammate(found.user, found.market, { email: String(email).slice(0, 300), role: String(role) });
  if (result.ok) refresh();
  return result;
}

export async function resendTeamInviteAction(slug: string, inviteId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await resendTeamInvite(found.user, found.market, String(inviteId));
  if (result.ok) refresh();
  return result;
}

export async function revokeTeamInviteAction(slug: string, inviteId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await revokeTeamInvite(found.user, found.market, String(inviteId));
  if (result.ok) refresh();
  return result;
}

export async function changeTeamRoleAction(slug: string, memberId: string, role: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await changeTeamRole(found.user, found.market, String(memberId).slice(0, 100), String(role));
  if (result.ok) refresh();
  return result;
}

/** Remove a teammate, or leave when `memberId` is the caller's own id. */
export async function removeTeamMemberAction(slug: string, memberId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await removeTeamMember(found.user, found.market, String(memberId).slice(0, 100));
  if (result.ok) refresh();
  return result;
}

export async function transferOwnershipAction(slug: string, memberId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await transferOwnership(found.user, found.market, String(memberId).slice(0, 100));
  if (result.ok) refresh();
  return result;
}
