/**
 * What a helper sees of a market: the facts they need on market day and
 * nothing they could change. Kept apart from the vendor desk
 * (./vendors.ts `marketVendorDesk`), which is for owners and managers.
 */
import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { approvedSeasonDates } from './seasonOffer';
import { inCurrentSeason } from './seasonsSql';
import { marketAccess } from './marketAccess';
import type { SessionUser } from './organizer';

const { vendorApplications, vendors } = dbSchema;

export interface HelperVendor {
  id: string;
  name: string;
  slug: string;
  days: string[];
  approvedDates: string[] | null;
  stallNote: string | null;
}

/** Vendors the market approved, by name. Null when the account may not look. */
export async function approvedVendorsFor(user: SessionUser, marketId: string): Promise<HelperVendor[] | null> {
  if (!(await marketAccess(user, marketId)).can('view')) return null;
  const rows = await getDb()
    .select({
      id: vendors.id,
      name: vendors.name,
      slug: vendors.slug,
      days: vendorApplications.days,
      decisions: vendorApplications.decisions,
      stallNote: vendorApplications.stallNote,
    })
    .from(vendorApplications)
    .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
    .where(and(eq(vendorApplications.marketId, marketId), eq(vendorApplications.status, 'approved'), inCurrentSeason(), isNull(vendors.suspendedAt)))
    .orderBy(asc(vendors.name))
    .limit(300);
  return rows.map(({ decisions, ...row }) => ({
    ...row,
    days: Array.isArray(row.days) ? (row.days as string[]) : [],
    approvedDates: approvedSeasonDates(decisions),
  }));
}
