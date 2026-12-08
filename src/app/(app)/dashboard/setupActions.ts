'use server';

/** The setup checklist's own buttons: tick a step the organizer confirms by hand, or put the list away. */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser, canManageMarket, type ActionResult } from '@/lib/organizer';
import { updateMarketSettings } from '@/lib/marketSettings';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return null;
  const market = await getPublishedMarket(String(slug));
  if (!market || !(await canManageMarket(user, market.id))) return null;
  return { user, market };
}

const FAILED: ActionResult = { ok: false, error: 'That did not save. Reload the page and try again.' };

export async function markSetupStepAction(slug: string, step: 'listing' | 'link'): Promise<ActionResult> {
  const found = await context(slug);
  if (!found || (step !== 'listing' && step !== 'link')) return FAILED;
  const now = new Date();
  await updateMarketSettings(found.market.id, step === 'listing' ? { setupListingCheckedAt: now } : { setupLinkSharedAt: now }, found.user.id);
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

export async function dismissSetupAction(slug: string): Promise<ActionResult> {
  const found = await context(slug);
  if (!found) return FAILED;
  await updateMarketSettings(found.market.id, { setupDismissedAt: new Date() }, found.user.id);
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
