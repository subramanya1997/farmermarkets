'use server';

/** Admin actions for self-serve publishing. Each re-checks that the caller is an admin. */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser, isAdmin, type ActionResult } from '@/lib/organizer';
import { revertAuditEntry, setMarketReviewRequired } from '@/lib/marketAudit';

const NOT_ALLOWED: ActionResult = { ok: false, error: 'Not allowed.' };

export async function revertAuditEntryAction(id: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user || !isAdmin(user)) return NOT_ALLOWED;
  const result = await revertAuditEntry(user, String(id));
  revalidatePath('/admin', 'layout');
  return result;
}

export async function setMarketReviewAction(slug: string, required: boolean): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user || !isAdmin(user)) return NOT_ALLOWED;
  const market = await getPublishedMarket(String(slug));
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const result = await setMarketReviewRequired(user, market, required === true);
  revalidatePath('/admin', 'layout');
  return result;
}
