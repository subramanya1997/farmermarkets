'use server';

/**
 * Server actions for the roster import. Each one re-checks the session;
 * src/lib/rosterInvites.ts checks the role, the caps and every row.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser, type ActionResult } from '@/lib/organizer';
import { approveReturningVendors, cancelRosterInvite, importRoster, resendRosterInvite, type RosterImportResult } from '@/lib/rosterInvites';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

function refresh() {
  revalidatePath('/dashboard', 'layout');
}

export async function importRosterAction(slug: string, rows: unknown): Promise<RosterImportResult | { ok: false; error: string }> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await importRoster(found.user, found.market, rows);
  if (result.ok) refresh();
  return result;
}

export async function resendRosterInviteAction(slug: string, inviteId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await resendRosterInvite(found.user, found.market, String(inviteId));
  if (result.ok) refresh();
  return result;
}

export async function cancelRosterInviteAction(slug: string, inviteId: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await cancelRosterInvite(found.user, found.market, String(inviteId));
  if (result.ok) refresh();
  return result;
}

export async function approveReturningVendorsAction(slug: string): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await approveReturningVendors(found.user, found.market);
  if (result.ok) refresh();
  return result;
}
