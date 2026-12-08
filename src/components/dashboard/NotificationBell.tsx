import { getSessionUser } from '@/lib/organizer';
import { notificationsFor } from '@/lib/notify';
import { NotificationMenu } from './NotificationMenu';

/**
 * The bell in the top bar of every dashboard: the signed-in account's own
 * notifications (src/lib/notify.ts). Rendered inside Suspense by the shell,
 * so a slow read never holds the page back.
 */
export async function NotificationBell() {
  const user = await getSessionUser();
  if (!user?.emailVerified) return null;
  const { items, unread } = await notificationsFor(user.id);
  return <NotificationMenu items={items} unread={unread} />;
}
