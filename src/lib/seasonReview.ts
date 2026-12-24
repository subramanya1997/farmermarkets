import 'server-only';
import { and, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { canReviewApplications } from './applicationAccess';
import { notify } from './notify';
import type { SessionUser, ActionResult } from './organizer';
import { inLiveSeason } from './seasonsSql';
import { editSeasonReview, STALE_REVIEW } from './seasonReviewRules';

const { vendorApplications: applications, vendors } = dbSchema;

/** Only a reviewer may see the signed terms and booth contact. Never send this object to a helper. */
export async function seasonReviewFor(user: SessionUser, marketId: string, applicationId: string) {
  if (!z.uuid().safeParse(applicationId).success) return null;
  if (!(await canReviewApplications(user, marketId))) return null;
  const [row] = await getDb()
    .select({
      submission: applications.submission,
      decisions: applications.decisions,
      seasonId: applications.seasonId,
      userId: vendors.userId,
    })
    .from(applications)
    .innerJoin(vendors, eq(vendors.id, applications.vendorId))
    .where(and(
      eq(applications.id, applicationId),
      eq(applications.marketId, marketId),
      or(isNotNull(vendors.profile), isNotNull(applications.business)),
      isNull(vendors.suspendedAt),
      ne(applications.status, 'withdrawn'),
    ));
  if (!row?.submission || !row.decisions || !row.seasonId) return null;
  return { submission: row.submission, decisions: row.decisions, seasonId: row.seasonId, userId: row.userId };
}

export async function saveSeasonReview(user: SessionUser, market: FarmerMarket, applicationId: string, input: unknown): Promise<ActionResult> {
  const review = await seasonReviewFor(user, market.id, applicationId);
  if (!review) return { ok: false, error: 'This application is unavailable.' };
  const now = new Date();
  const edited = editSeasonReview(review.submission, review.decisions, input, user.id, now);
  if (!edited.ok) return edited;

  // Compare the whole signed request and decision version on the write. A reapplication
  // can restart at version zero, so checking only the counter would lose a concurrent edit.
  const [changed] = await getDb()
    .update(applications)
    .set({ decisions: edited.decisions, updatedAt: now })
    .where(and(
      eq(applications.id, applicationId),
      eq(applications.marketId, market.id),
      eq(applications.seasonId, review.seasonId),
      inLiveSeason(),
      inArray(applications.status, ['pending', 'approved', 'waitlisted']),
      eq(applications.submission, review.submission),
      eq(applications.decisions, review.decisions),
    ))
    .returning({ id: applications.id });
  if (!changed) return { ok: false, error: STALE_REVIEW };
  await notify({
    to: review.userId,
    kind: 'application_lines',
    marketId: market.id,
    title: `${market.name} reviewed your dates and products`,
    href: `/vendor/markets/apply?market=${encodeURIComponent(market.slug)}&season=${review.seasonId}`,
  });
  return { ok: true, message: 'Review saved.' };
}
