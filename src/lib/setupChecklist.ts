/**
 * The setup checklist on a claimed market's dashboard: a few first steps
 * with progress, each one tap away, gone once done or dismissed.
 *
 * A step is done when the thing itself exists (a photo, an invitation, a
 * teammate), or when the organizer said so (the listing looks right, the
 * apply link was shared). Nothing here is required: it is a guide.
 */
import 'server-only';
import { and, count, eq, inArray } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { MarketRole } from './marketRoles';
import { marketSettingsMap } from './marketSettings';

const { marketManagers, marketTeamInvites, marketVendorInvites, vendorApplications } = dbSchema;

export type SetupStepKey = 'listing' | 'photo' | 'vendors' | 'team';

export interface SetupChecklist {
  steps: { key: SetupStepKey; done: boolean }[];
  done: number;
}

interface SetupMarket {
  market: { id: string };
  role: MarketRole | null;
  awaitingClaim: boolean;
  lastApprovedAt: Date | null;
  photos: { live: number; waiting: number };
}

async function countsBy(table: 'team' | 'teamInvites' | 'vendorInvites' | 'applications', ids: string[]): Promise<Map<string, number>> {
  const db = getDb();
  const rows =
    table === 'team'
      ? await db.select({ id: marketManagers.marketId, n: count() }).from(marketManagers).where(inArray(marketManagers.marketId, ids)).groupBy(marketManagers.marketId)
      : table === 'teamInvites'
        ? await db
            .select({ id: marketTeamInvites.marketId, n: count() })
            .from(marketTeamInvites)
            .where(and(inArray(marketTeamInvites.marketId, ids), eq(marketTeamInvites.status, 'pending')))
            .groupBy(marketTeamInvites.marketId)
        : table === 'vendorInvites'
          ? await db
              .select({ id: marketVendorInvites.marketId, n: count() })
              .from(marketVendorInvites)
              .where(inArray(marketVendorInvites.marketId, ids))
              .groupBy(marketVendorInvites.marketId)
          : await db
              .select({ id: vendorApplications.marketId, n: count() })
              .from(vendorApplications)
              .where(inArray(vendorApplications.marketId, ids))
              .groupBy(vendorApplications.marketId);
  return new Map(rows.map((row) => [row.id, row.n]));
}

/**
 * The checklist for each market that should still show one: the viewer is
 * an owner or manager, the claim is approved, it was not dismissed and at
 * least one step is open. Managers do not get the team step, which only an
 * owner can do.
 */
export async function setupChecklists(summaries: readonly SetupMarket[]): Promise<Map<string, SetupChecklist>> {
  const eligible = summaries.filter((summary) => !summary.awaitingClaim && (summary.role === 'owner' || summary.role === 'manager'));
  const result = new Map<string, SetupChecklist>();
  if (eligible.length === 0) return result;
  const ids = eligible.map((summary) => summary.market.id);
  const settings = await marketSettingsMap(ids);
  const open = eligible.filter((summary) => !settings.get(summary.market.id)?.setupDismissedAt);
  if (open.length === 0) return result;
  const openIds = open.map((summary) => summary.market.id);
  const [team, teamInvites, vendorInvites, applications] = await Promise.all([
    countsBy('team', openIds),
    countsBy('teamInvites', openIds),
    countsBy('vendorInvites', openIds),
    countsBy('applications', openIds),
  ]);
  for (const summary of open) {
    const id = summary.market.id;
    const flags = settings.get(id);
    const steps: SetupChecklist['steps'] = [
      { key: 'listing', done: Boolean(flags?.setupListingCheckedAt || summary.lastApprovedAt) },
      { key: 'photo', done: summary.photos.live + summary.photos.waiting > 0 },
      { key: 'vendors', done: Boolean(flags?.setupLinkSharedAt) || (vendorInvites.get(id) ?? 0) > 0 || (applications.get(id) ?? 0) > 0 },
      ...(summary.role === 'owner' ? [{ key: 'team' as const, done: (team.get(id) ?? 0) > 1 || (teamInvites.get(id) ?? 0) > 0 }] : []),
    ];
    const done = steps.filter((step) => step.done).length;
    if (done < steps.length) result.set(id, { steps, done });
  }
  return result;
}
