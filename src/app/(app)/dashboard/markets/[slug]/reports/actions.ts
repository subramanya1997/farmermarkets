'use server';

/**
 * Server actions for a market's reports: what vendors are asked, the SNAP
 * and token log, and typing in a vendor's paper slip. Each one re-checks the
 * session; src/lib/marketSales.ts checks that the account manages the market.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { saveSalesForVendor, saveSalesSettings, saveTokenDay, type SalesActionResult } from '@/lib/marketSales';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

function refresh(slug: string) {
  revalidatePath(`/dashboard/markets/${slug}/reports`, 'layout');
}

export async function saveSalesSettingsAction(slug: string, input: unknown): Promise<SalesActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await saveSalesSettings(found.user, found.market, input);
  if (result.ok) {
    refresh(found.market.slug);
    revalidatePath('/vendor', 'layout');
  }
  return result;
}

export async function saveTokenDayAction(slug: string, input: unknown): Promise<SalesActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await saveTokenDay(found.user, found.market, input);
  if (result.ok) refresh(found.market.slug);
  return result;
}

export async function saveSalesForVendorAction(slug: string, vendorId: string, input: unknown): Promise<SalesActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await saveSalesForVendor(found.user, found.market, String(vendorId), input);
  if (result.ok) {
    refresh(found.market.slug);
    revalidatePath('/vendor', 'layout');
  }
  return result;
}
