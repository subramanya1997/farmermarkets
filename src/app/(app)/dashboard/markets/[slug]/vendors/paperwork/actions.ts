'use server';

/**
 * Server actions for an organizer's paperwork page: the rules by product and
 * "ask for a new copy". Each one re-checks the session; src/lib/compliance.ts
 * checks that the account manages the market.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { askForDocuments, saveRules, setPresetRule } from '@/lib/compliance';
import type { VendorActionResult } from '@/lib/vendors';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

function refresh(slug: string) {
  revalidatePath(`/dashboard/markets/${slug}/vendors`, 'layout');
}

export async function setPresetRuleAction(slug: string, presetId: string, on: boolean): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await setPresetRule(found.user, found.market, String(presetId), Boolean(on));
  if (result.ok) refresh(found.market.slug);
  return result;
}

export async function saveRulesAction(slug: string, items: unknown): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await saveRules(found.user, found.market, items);
  if (result.ok) refresh(found.market.slug);
  return result;
}

export async function askForDocumentsAction(slug: string, applicationId: string): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await askForDocuments(found.user, found.market, String(applicationId));
  if (result.ok) refresh(found.market.slug);
  return result;
}
