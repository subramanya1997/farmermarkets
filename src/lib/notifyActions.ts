'use server';

/** The bell's two buttons. An account only ever marks its own notifications. */
import { revalidatePath } from 'next/cache';
import { getSessionUser } from './organizer';
import { markNotificationsRead } from './notify';

export async function markNotificationReadAction(id: string): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  await markNotificationsRead(user.id, [String(id)]);
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  await markNotificationsRead(user.id);
  revalidatePath('/dashboard', 'layout');
  revalidatePath('/vendor', 'layout');
  revalidatePath('/admin', 'layout');
}
