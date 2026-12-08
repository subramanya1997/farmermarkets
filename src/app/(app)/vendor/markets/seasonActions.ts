'use server';

/** Server actions for a vendor's season applications. Each one re-checks the session. */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { applyAgain } from '@/lib/seasons';
import { inVendorPreview, PREVIEW_ERROR, type VendorActionResult } from '@/lib/vendors';

/** One tap: apply for `seasonId` at this market with last season's answers and valid documents. */
export async function applyAgainAction(slug: string, seasonId: string | null): Promise<VendorActionResult & { needsForm?: boolean }> {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false, error: 'Your session ended. Sign in again to continue.' };
  if (await inVendorPreview(user)) return PREVIEW_ERROR;
  const market = await getPublishedMarket(String(slug));
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const result = await applyAgain(user, market, typeof seasonId === 'string' && seasonId ? seasonId.slice(0, 40) : null);
  if (result.ok) revalidatePath('/vendor', 'layout');
  return result;
}
