import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/organizer';
import { inVendorPreview } from '@/lib/vendors';
import { saveVendorMarketAlerts, vendorMarketAlertArea, type MarketAlertArea } from '@/lib/vendorMarketAlerts';
import type { DiscoveryOrigin } from '@/lib/vendorDiscovery';
import { MarketAlertSettings } from './MarketAlertSettings';

async function save(input: MarketAlertArea | null) {
  'use server';
  const user = await getSessionUser();
  if (!user?.emailVerified || await inVendorPreview(user)) {
    return { ok: false as const, error: 'Sign in to a verified account to manage alerts.' };
  }
  try {
    const area = await saveVendorMarketAlerts(user.id, input);
    revalidatePath('/vendor/settings');
    return { ok: true as const, area };
  } catch {
    return { ok: false as const, error: 'Could not save these alerts. Please try again.' };
  }
}

export async function VendorMarketAlerts({ origin }: { origin?: DiscoveryOrigin }) {
  const user = await getSessionUser();
  if (!user?.emailVerified || await inVendorPreview(user)) return null;
  const initial = await vendorMarketAlertArea(user.id);
  return <MarketAlertSettings initial={initial} origin={origin} saveAction={save} />;
}
