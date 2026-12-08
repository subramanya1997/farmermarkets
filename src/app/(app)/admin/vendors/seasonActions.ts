'use server';

/** Admin action for the wait-list: the same third decision an organizer has. Re-checks that the caller is an admin. */
import { revalidatePath } from 'next/cache';
import { getSessionUser, isAdmin } from '@/lib/organizer';
import { waitlistApplicationAsAdmin } from '@/lib/seasons';
import type { VendorActionResult } from '@/lib/vendors';

export async function adminWaitlistApplicationAction(vendorId: string, applicationId: string, note?: string): Promise<VendorActionResult> {
  const user = await getSessionUser();
  if (!isAdmin(user)) return { ok: false, error: 'Not allowed.' };
  const clean = typeof note === 'string' ? note.trim().slice(0, 1000) || undefined : undefined;
  const result = await waitlistApplicationAsAdmin(user!, String(applicationId), clean);
  if (result.ok) {
    revalidatePath('/admin', 'layout');
    revalidatePath(`/admin/vendors/${String(vendorId)}`);
  }
  return result;
}
