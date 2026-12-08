'use server';

/**
 * Server actions for a vendor's sales entries. Each one re-checks the
 * session; src/lib/marketSales.ts takes the vendor from the account and
 * checks they are listed at the market, so a slug or an entry id from
 * someone else's page does nothing.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { inVendorPreview } from '@/lib/vendors';
import { deleteSalesReport, saveSalesReport, type SalesActionResult } from '@/lib/marketSales';

const SIGN_IN_ERROR: SalesActionResult = { ok: false, error: 'Your session ended. Sign in again to continue.' };
const PREVIEW: SalesActionResult = { ok: false, error: 'This is a preview, so nothing was saved. Exit the preview to make changes.' };

async function verifiedUser() {
  const user = await getSessionUser();
  return user?.emailVerified ? user : null;
}

export async function saveSalesReportAction(slug: string, input: unknown): Promise<SalesActionResult> {
  const user = await verifiedUser();
  if (!user) return SIGN_IN_ERROR;
  if (await inVendorPreview(user)) return PREVIEW;
  const market = await getPublishedMarket(String(slug));
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const result = await saveSalesReport(user, market, input);
  if (result.ok) revalidatePath('/vendor', 'layout');
  return result;
}

export async function deleteSalesReportAction(reportId: string): Promise<SalesActionResult> {
  const user = await verifiedUser();
  if (!user) return SIGN_IN_ERROR;
  if (await inVendorPreview(user)) return PREVIEW;
  const result = await deleteSalesReport(user, String(reportId));
  if (result.ok) revalidatePath('/vendor', 'layout');
  return result;
}
