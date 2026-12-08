'use server';

/**
 * Server actions for the vendor's paperwork: sending a document for what a
 * market asked for, and replacing a document with a new copy. Each one
 * re-checks the session and refuses inside an admin preview;
 * src/lib/compliance.ts loads every row by id AND owner.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import { fulfillNeed, replaceDocument } from '@/lib/compliance';
import { inVendorPreview, PREVIEW_ERROR, type VendorActionResult } from '@/lib/vendors';

const SIGN_IN_ERROR: VendorActionResult = { ok: false, error: 'Your session ended. Sign in again to continue.' };

async function vendorUser() {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: SIGN_IN_ERROR };
  if (await inVendorPreview(user)) return { error: PREVIEW_ERROR };
  return { user };
}

/** Send `documentId` for one thing a market asked for (and for the same rule at the vendor's other markets). */
export async function fulfillNeedAction(slug: string, itemId: string, documentId: string, expiresOn?: string): Promise<VendorActionResult> {
  const found = await vendorUser();
  if ('error' in found) return found.error!;
  const market = await getPublishedMarket(String(slug));
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const expires = typeof expiresOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ? expiresOn : undefined;
  const result = await fulfillNeed(found.user, market, String(itemId).slice(0, 40), String(documentId), expires);
  if (result.ok) revalidatePath('/vendor', 'layout');
  return result;
}

/** Swap in an uploaded file for a document; the old copy is kept. */
export async function replaceDocumentAction(documentId: string, input: { pathname: string; expires_on?: string }): Promise<VendorActionResult> {
  const found = await vendorUser();
  if ('error' in found) return found.error!;
  const result = await replaceDocument(found.user, String(documentId), {
    pathname: String(input?.pathname ?? '').slice(0, 500),
    expires_on: typeof input?.expires_on === 'string' ? input.expires_on : '',
  });
  if (result.ok) revalidatePath('/vendor', 'layout');
  return result;
}
