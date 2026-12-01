import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';

const { marketClaims, marketChangeRequests, vendors } = dbSchema;

/**
 * After a decision: the oldest thing still waiting that has its own review
 * page (a claim, a listing update, a vendor profile), so the queue clears one
 * after another without a trip back to the list. Null when none is left.
 */
export async function nextReviewHref(): Promise<string | null> {
  const db = getDb();
  const [claims, changes, [vendor]] = await Promise.all([
    db
      .select({ id: marketClaims.id, userId: marketClaims.userId, marketId: marketClaims.marketId })
      .from(marketClaims)
      .where(eq(marketClaims.status, 'pending'))
      .orderBy(asc(marketClaims.createdAt)),
    db
      .select({ id: marketChangeRequests.id, userId: marketChangeRequests.userId, marketId: marketChangeRequests.marketId })
      .from(marketChangeRequests)
      .where(eq(marketChangeRequests.status, 'pending'))
      .orderBy(asc(marketChangeRequests.createdAt)),
    db.select({ id: vendors.id }).from(vendors).where(eq(vendors.status, 'pending')).orderBy(asc(vendors.submittedAt)).limit(1),
  ]);
  if (claims[0]) return `/admin/claims/${claims[0].id}`;
  // Edits from someone whose claim is still waiting are decided with that claim.
  const change = changes.find((row) => !claims.some((claim) => claim.userId === row.userId && claim.marketId === row.marketId));
  if (change) return `/admin/changes/${change.id}`;
  if (vendor) return `/admin/vendors/${vendor.id}`;
  return null;
}
