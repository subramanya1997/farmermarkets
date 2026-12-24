import 'server-only';
import { cache } from 'react';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { canReview, organizerPreviewMarket, type SessionUser } from './organizer';
import { marketAccess } from './marketAccess';
import { roleCan } from './marketRoles';

const { marketManagers, vendorApplications } = dbSchema;

/** Losing the last team member must never send an organizer's intake to the platform. */
export const organizerIntake = cache(async (marketId: string): Promise<boolean> => {
  const db = getDb();
  const [manager] = await db.select({ id: marketManagers.userId }).from(marketManagers)
    .where(and(eq(marketManagers.marketId, marketId), inArray(marketManagers.role, ['owner', 'manager']))).limit(1);
  if (manager) return true;
  const [prior] = await db.select({ id: vendorApplications.id }).from(vendorApplications)
    .where(and(eq(vendorApplications.marketId, marketId), isNotNull(vendorApplications.business))).limit(1);
  return !!prior;
});

/** The directory queue only brokers unclaimed markets. An explicit admin
 * preview grants organizer tools for the selected market on /dashboard. */
export async function canReviewApplications(user: SessionUser, marketId: string): Promise<boolean> {
  const access = await marketAccess(user, marketId);
  if (roleCan(access.role, 'manage')) return true;
  // Queue decisions for unclaimed markets also run outside a browser request.
  if (!access.role && canReview(user) && !(await organizerIntake(marketId))) return true;
  return access.admin && (await organizerPreviewMarket(user))?.id === marketId;
}
