import 'server-only';
import { cache } from 'react';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { canReview, type SessionUser } from './organizer';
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

/** Directory admins only broker applications for listings with no organizer. */
export async function canReviewApplications(user: SessionUser, marketId: string): Promise<boolean> {
  const access = await marketAccess(user, marketId);
  if (roleCan(access.role, 'manage')) return true;
  return !access.role && canReview(user) && !(await organizerIntake(marketId));
}
