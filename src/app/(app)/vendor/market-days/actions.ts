'use server';

/** A vendor's answer for a market day. Re-checks the session; src/lib/stalls.ts checks the market approved them. */
import { revalidatePath } from 'next/cache';
import { getSessionUser, type ActionResult } from '@/lib/organizer';
import { setVendorAttendance } from '@/lib/stalls';
import { inVendorPreview } from '@/lib/vendors';

export async function setVendorAttendanceAction(input: {
  marketId: string;
  day: string;
  said: 'coming' | 'not_coming' | null;
  note?: string;
}): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { ok: false, error: 'Your session ended. Sign in again to continue.' };
  if (await inVendorPreview(user)) return { ok: false, error: 'This is a preview, so nothing was saved. Exit the preview to make changes.' };
  const result = await setVendorAttendance(user, {
    marketId: String(input?.marketId ?? ''),
    day: String(input?.day ?? ''),
    said: input?.said ?? null,
    note: typeof input?.note === 'string' ? input.note : undefined,
  });
  if (result.ok) {
    revalidatePath('/vendor/market-days');
    revalidatePath('/vendor');
  }
  return result;
}
